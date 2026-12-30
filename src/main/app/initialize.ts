// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import path from 'path';
import {pathToFileURL} from 'url';

import type {IpcMainInvokeEvent} from 'electron';
import {app, BrowserWindow, ipcMain, nativeTheme, net, protocol, session} from 'electron';
import installExtension, {REACT_DEVELOPER_TOOLS, REDUX_DEVTOOLS} from 'electron-devtools-installer';
import isDev from 'electron-is-dev';
import Joi from 'joi';

import CallsWidgetWindow from 'app/callsWidgetWindow';
import MainWindow from 'app/mainWindow/mainWindow';
import MenuManager from 'app/menus';
import NavigationManager from 'app/navigationManager';
import {setupBadge} from 'app/system/badge';
import Tray from 'app/system/tray/tray';
import WebContentsManager from 'app/views/webContentsManager';
import {
    QUIT,
    NOTIFY_MENTION,
    GET_AVAILABLE_SPELL_CHECKER_LANGUAGES,
    USER_ACTIVITY_UPDATE,
    PING_DOMAIN,
    OPEN_APP_MENU,
    GET_CONFIGURATION,
    GET_LOCAL_CONFIGURATION,
    UPDATE_CONFIGURATION,
    UPDATE_PATHS,
    GET_DARK_MODE,
    DOUBLE_CLICK_ON_WINDOW,
    TOGGLE_SECURE_INPUT,
    GET_APP_INFO,
    DEVELOPER_MODE_UPDATED,
    SERVER_ADDED,
    GET_FULL_SCREEN_STATUS,
    SERVER_PRE_AUTH_SECRET_CHANGED,
    SERVER_URL_CHANGED,
} from 'common/communication';
import Config from 'common/config';
import {MATTERMOST_PROTOCOL} from 'common/constants';
import {Logger} from 'common/log';
import ServerManager from 'common/servers/serverManager';
import {parseURL} from 'common/utils/url';
import {ipcValidate} from 'common/Validator';
import AppVersionManager from 'main/AppVersionManager';
import AutoLauncher from 'main/AutoLauncher';
import {configPath, updatePaths} from 'main/constants';
import CriticalErrorHandler from 'main/CriticalErrorHandler';
import DeveloperMode from 'main/developerMode';
import downloadsManager from 'main/downloadsManager';
import {maybeRegisterE2eHooks} from 'main/e2e/register';
import i18nManager from 'main/i18nManager';
import NonceManager from 'main/nonceManager';
import {getDoNotDisturb} from 'main/notifications';
import parseArgs from 'main/ParseArgs';
import PerformanceMonitor from 'main/performanceMonitor';
import secureStorage from 'main/secureStorage';
import AllowProtocolDialog from 'main/security/allowProtocolDialog';
import LocalNetworkAccessManager from 'main/security/localNetworkAccess';
import PermissionsManager from 'main/security/permissionsManager';
import PreAuthManager from 'main/security/preAuthManager';
import sentryHandler from 'main/sentryHandler';
import SessionAttributesManager from 'main/sessionAttributes/sessionAttributesManager';
import updateNotifier from 'main/updateNotifier';
import UserActivityMonitor from 'main/UserActivityMonitor';

import {
    handleAppActivate,
    handleAppBeforeQuit,
    handleAppBrowserWindowCreated,
    handleAppCertificateError,
    handleAppSecondInstance,
    handleAppWillFinishLaunching,
    handleAppWindowAllClosed,
    handleChildProcessGone,
} from './app';
import {
    handleConfigUpdate,
    handleDarkModeChange,
    handleDeveloperModeUpdated,
    handleGetConfiguration,
    handleGetLocalConfiguration,
    handleUpdateTheme,
    updateConfiguration,
} from './config';
import {
    handleMainWindowIsShown,
    handleAppVersion,
    handleMentionNotification,
    handleOpenAppMenu,
    handleQuit,
    handlePingDomain,
    handleToggleSecureInput,
} from './intercom';
import {
    clearAppCache,
    getDeeplinkingURL,
    shouldShowTrayIcon,
    updateSpellCheckerLocales,
    wasUpdated,
    updateServerInfos,
} from './utils';
import {
    handleDoubleClick,
    handleGetDarkMode,
} from './windows';

const log = new Logger('App.Initialize');

/**
- Main entry point for the application, ensures that everything initializes in the proper order
 */
export async function initialize() {
    CriticalErrorHandler.init();
    global.willAppQuit = false;

    // initialization that can run before the app is ready
    initializeArgs();
    await initializeConfig();
    initializeAppEventListeners();
    initializeBeforeAppReady();

    // wait for registry config data to load and app ready event
    await Promise.all([
        app.whenReady(),
    ]);

    // no need to continue initializing if app is quitting
    if (global.willAppQuit) {
        return;
    }

    // initialization that should run once the app is ready
    initializeInterCommunicationEventListeners();
    await initializeAfterAppReady();
}

//
// initialization sub functions
//

function initializeArgs() {
    global.args = parseArgs(process.argv.slice(1));

    global.isDev = isDev && !global.args.disableDevMode; // this doesn't seem to be right and isn't used as the single source of truth

    if (global.args.dataDir) {
        app.setPath('userData', path.resolve(global.args.dataDir));
        updatePaths(true);
    }
}

async function initializeConfig() {
    return new Promise<void>((resolve) => {
        Config.once('update', (configData) => {
            Config.on('update', handleConfigUpdate);
            Config.on('darkModeChange', handleDarkModeChange);
            Config.on('error', (error) => {
                log.error(error);
            });
            handleConfigUpdate(configData);

            // can only call this before the app is ready
            // eslint-disable-next-line no-undef
            // eslint-disable-next-line @typescript-eslint/ban-ts-comment
            // @ts-ignore
            if (Config.enableHardwareAcceleration === false || __DISABLE_GPU__) {
                app.disableHardwareAcceleration();
            }

            sentryHandler.init();

            resolve();
        });
        Config.init(configPath, app.name);
        ipcMain.on(UPDATE_PATHS, () => {
            log.debug('Config.UPDATE_PATHS');

            Config.setConfigPath(configPath);
            if (Config.data) {
                Config.reload();
            }
        });
    });
}

function initializeAppEventListeners() {
    app.on('second-instance', handleAppSecondInstance);
    app.on('window-all-closed', handleAppWindowAllClosed);
    app.on('browser-window-created', handleAppBrowserWindowCreated);
    app.on('activate', handleAppActivate);
    app.on('before-quit', handleAppBeforeQuit);
    app.on('certificate-error', handleAppCertificateError);
    app.on('child-process-gone', handleChildProcessGone);
    app.on('will-finish-launching', handleAppWillFinishLaunching);
}

function initializeBeforeAppReady() {
    if (!Config.data) {
        log.error('No config loaded');
        return;
    }

    if (process.env.NODE_ENV !== 'test') {
        app.enableSandbox();
    }

    // prevent using a different working directory, which happens on windows running after installation.
    const expectedPath = path.dirname(process.execPath);
    if (process.cwd() !== expectedPath && !isDev) {
        log.warn(`Current working directory is ${process.cwd()}, changing into ${expectedPath}`);
        process.chdir(expectedPath);
    }

    Tray.refreshImages(Config.trayIconTheme);

    // E2E tests intentionally launch multiple Electron instances in parallel.
    // Skip the single-instance lock in test mode so secondary workers do not exit during startup.
    // If there is already an instance, quit this one
    // eslint-disable-next-line no-undef
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore
    if (!__IS_MAC_APP_STORE__ && (process.env.NODE_ENV !== 'test' || process.env.MM_E2E_USE_SINGLE_INSTANCE_LOCK === 'true')) {
        const gotTheLock = app.requestSingleInstanceLock();
        if (!gotTheLock) {
            app.exit();
            global.willAppQuit = true;
        }
    }

    AllowProtocolDialog.init();

    if (isDev && process.env.NODE_ENV !== 'test') {
        app.setAsDefaultProtocolClient('mattermost-dev', process.execPath, [path.resolve(process.cwd(), 'dist/')]);
    } else {
        app.setAsDefaultProtocolClient(MATTERMOST_PROTOCOL);
    }

    if (process.platform === 'darwin' || process.platform === 'win32') {
        nativeTheme.on('updated', handleUpdateTheme);
    }

    protocol.registerSchemesAsPrivileged([
        {scheme: 'mattermost-desktop', privileges: {standard: true}},
    ]);
}

function initializeInterCommunicationEventListeners() {
    ipcMain.handle(NOTIFY_MENTION, ipcValidate(handleMentionNotification, [
        Joi.string().allow('').required(),
        Joi.string().allow('').required(),
        Joi.string().allow('').required(),
        Joi.string().allow('').required(),
        Joi.string().allow('').required(),
        Joi.boolean().required(),
        Joi.string().allow('').required(),
    ]));
    ipcMain.handle(GET_APP_INFO, handleAppVersion);

    if (process.platform !== 'darwin') {
        ipcMain.on(OPEN_APP_MENU, ipcValidate(handleOpenAppMenu, [Joi.number().integer().min(0).required()]));
    }

    ipcMain.on(QUIT, handleQuit);

    ipcMain.handle(GET_AVAILABLE_SPELL_CHECKER_LANGUAGES, () => session.defaultSession.availableSpellCheckerLanguages);
    ipcMain.handle(PING_DOMAIN, handlePingDomain);
    ipcMain.handle(GET_CONFIGURATION, handleGetConfiguration);
    ipcMain.handle(GET_LOCAL_CONFIGURATION, handleGetLocalConfiguration);
    ipcMain.on(UPDATE_CONFIGURATION, updateConfiguration);

    ipcMain.handle(GET_DARK_MODE, handleGetDarkMode);
    ipcMain.on(DOUBLE_CLICK_ON_WINDOW, handleDoubleClick);
    DeveloperMode.on(DEVELOPER_MODE_UPDATED, handleDeveloperModeUpdated);

    ipcMain.on(TOGGLE_SECURE_INPUT, handleToggleSecureInput);

    ipcMain.handle(GET_FULL_SCREEN_STATUS, (event: IpcMainInvokeEvent) => {
        return BrowserWindow.fromWebContents(event.sender)?.isFullScreen();
    });
}

async function initializeAfterAppReady() {
    maybeRegisterE2eHooks();

    // Block all NTLM/Negotiate requests by default
    session.defaultSession.allowNTLMCredentialsForDomains('');

    protocol.handle('mattermost-desktop', (request: Request) => {
        const url = parseURL(request.url);
        if (!url) {
            return new Response('bad', {status: 400});
        }

        // Including this snippet from the handler docs to check for path traversal
        // https://www.electronjs.org/docs/latest/api/protocol#protocolhandlescheme-handler
        const pathToServe = path.join(app.getAppPath(), 'renderer', url.pathname);
        const relativePath = path.relative(app.getAppPath(), pathToServe);
        const isSafe = relativePath && !relativePath.startsWith('..') && !path.isAbsolute(relativePath);
        if (!isSafe) {
            return new Response('bad', {status: 400});
        }

        return net.fetch(pathToFileURL(pathToServe).toString());
    });

    // Initialize secure storage after app is ready
    try {
        await secureStorage.init();
    } catch (error) {
        log.warn('Failed to initialize secure storage cache:', {error});
    }

    if (process.platform === 'darwin' || process.platform === 'win32') {
        handleUpdateTheme();
    }

    MainWindow.show();

    const updateServerInfo = (serverId: string) => {
        if (serverId) {
            updateServerInfos([ServerManager.getServer(serverId)!]);
        }
    };
    ServerManager.on(SERVER_ADDED, updateServerInfo);
    ServerManager.on(SERVER_URL_CHANGED, updateServerInfo);
    ServerManager.on(SERVER_PRE_AUTH_SECRET_CHANGED, updateServerInfo);

    ServerManager.on(SERVER_ADDED, PreAuthManager.loadPreAuthSecretForServer);
    ServerManager.init();
    ServerManager.off(SERVER_ADDED, PreAuthManager.loadPreAuthSecretForServer);

    app.setAppUserModelId('Mattermost.Desktop'); // Use explicit AppUserModelID
    const defaultSession = session.defaultSession;
    defaultSession.webRequest.onBeforeRequest(async (details, callback) => {
        try {
            let owningServerId: string | undefined;
            const webContentsId = details.webContentsId;
            if (webContentsId !== undefined) {
                const isCallsWidget = typeof CallsWidgetWindow?.isCallsWidget === 'function' &&
                    CallsWidgetWindow.isCallsWidget(webContentsId);
                if (isCallsWidget) {
                    const mainViewId = CallsWidgetWindow.mainViewId;
                    if (mainViewId) {
                        owningServerId = WebContentsManager.getView(mainViewId)?.serverId;
                    }
                } else {
                    owningServerId = WebContentsManager.getViewByWebContentsId(webContentsId)?.serverId;
                }
            }
            const evaluation = await LocalNetworkAccessManager.evaluateLocalNetworkRequest(details, owningServerId);

            if (evaluation.shouldCancel) {
                log.warn('Blocked server content from accessing local or private network URL', {
                    resourceType: details.resourceType,
                    origin: parseURL(details.url)?.origin,
                    webContentsId: details.webContentsId,
                });
                callback({cancel: true});
                return;
            }

            if (evaluation.allowedByTrustedOrigin) {
                log.info('Allowed server content to access trusted local or private network URL', {
                    serverId: evaluation.serverId,
                    resourceType: details.resourceType,
                    origin: evaluation.matchedOrigin ?? parseURL(details.url)?.origin,
                    webContentsId: details.webContentsId,
                });
            }
        } catch (error) {
            log.warn('Error while checking local network request policy', {error});
            callback({cancel: true});
            return;
        }

        callback({});
    });

    defaultSession.webRequest.onHeadersReceived((details, callback) => {
        const url = parseURL(details.url);
        if (url?.protocol === 'mattermost-desktop:' && url?.pathname.endsWith('html')) {
            callback({
                responseHeaders: {
                    ...details.responseHeaders,
                    'Content-Security-Policy': [`default-src 'self'; style-src 'self' 'nonce-${NonceManager.create(details.url)}'; media-src data:; img-src 'self' data:`],
                },
            });
            return;
        }

        // You can't call the callback more than once, so return if the preAuthManager handled it
        if (PreAuthManager.preAuthHeaderOnHeadersReceivedHander(details, callback)) {
            return;
        }

        downloadsManager.webRequestOnHeadersReceivedHandler(details, callback);
    });

    // Attach this to the server-validation session to handle pre-auth headers for server validation as well
    session.fromPartition('server-validation').webRequest.onHeadersReceived((details, callback) => {
        if (PreAuthManager.preAuthHeaderOnHeadersReceivedHander(details, callback)) {
            return;
        }

        callback({});
    });

    defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
        try {
            callback({
                requestHeaders: {
                    ...details.requestHeaders,
                    ...PreAuthManager.injectPreAuthSecret(details),
                    ...SessionAttributesManager.injectHeader(details),
                },
            });
        } catch (error) {
            log.debug('Header injector error', {error});
            callback({requestHeaders: details.requestHeaders});
        }
    });

    if (process.platform !== 'darwin') {
        defaultSession.on('spellcheck-dictionary-download-failure', (event, lang) => {
            if (Config.spellCheckerURL) {
                log.error(`There was an error while trying to load the dictionary definitions for ${lang} from fully the specified url. Please review you have access to the needed files. Url used was ${Config.spellCheckerURL}`);
            } else {
                log.warn(`There was an error while trying to download the dictionary definitions for ${lang}, spellchecking might not work properly.`);
            }
        });

        if (Config.spellCheckerURL) {
            const spellCheckerURL = Config.spellCheckerURL.endsWith('/') ? Config.spellCheckerURL : `${Config.spellCheckerURL}/`;
            log.info(`Configuring spellchecker using download URL: ${spellCheckerURL}`);
            defaultSession.setSpellCheckerDictionaryDownloadURL(spellCheckerURL);

            defaultSession.on('spellcheck-dictionary-download-success', (event, lang) => {
                log.info(`Dictionary definitions downloaded successfully for ${lang}`);
            });
        }
        updateSpellCheckerLocales();
    }

    if (typeof Config.canUpgrade === 'undefined') {
        // windows might not be ready, so we have to wait until it is
        Config.once('update', () => {
            log.debug('checkForUpdates');
            if (Config.canUpgrade && Config.autoCheckForUpdates) {
                setTimeout(() => {
                    updateNotifier.checkForUpdates(false);
                }, 5000);
            } else {
                log.info(`Autoupgrade disabled: ${Config.canUpgrade}`);
            }
        });
    } else if (Config.canUpgrade && Config.autoCheckForUpdates) {
        setTimeout(() => {
            updateNotifier.checkForUpdates(false);
        }, 5000);
    } else {
        log.info(`Autoupgrade disabled: ${Config.canUpgrade}`);
    }

    if (!global.isDev) {
        AutoLauncher.upgradeAutoLaunch();
    }

    // eslint-disable-next-line no-undef
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore
    if ((global.isDev || __IS_NIGHTLY_BUILD__) && !DeveloperMode.get('disableDevTools')) {
        installExtension([REACT_DEVELOPER_TOOLS, REDUX_DEVTOOLS], {
            loadExtensionOptions: {
                allowFileAccess: true,
            },
        }).
            then(([react, redux]) => log.info(`Added Extension:  ${react.name}, ${redux.name}`)).
            catch((err) => log.error('An error occurred: ', {err}));
    }

    let deeplinkingURL;

    NavigationManager.init();

    // Protocol handler for win32 and linux
    if (process.platform !== 'darwin') {
        const args = process.argv.slice(1);
        if (Array.isArray(args) && args.length > 0) {
            deeplinkingURL = getDeeplinkingURL(args);
            if (deeplinkingURL) {
                NavigationManager.openLinkInPrimaryTab(deeplinkingURL);
            }
        }
    }

    // Call this to initiate a permissions check for DND state
    getDoNotDisturb();

    DeveloperMode.switchOff('disableUserActivityMonitor', () => {
        // listen for status updates and pass on to renderer
        UserActivityMonitor.on('status', onUserActivityStatus);

        // start monitoring user activity (needs to be started after the app is ready)
        UserActivityMonitor.startMonitoring();
    }, () => {
        UserActivityMonitor.off('status', onUserActivityStatus);
        UserActivityMonitor.stopMonitoring();
    });

    if (shouldShowTrayIcon()) {
        Tray.init(Config.trayIconTheme);
    }
    setupBadge();

    defaultSession.on('will-download', downloadsManager.handleNewDownload);

    // needs to be done after app ready
    // must be done before update menu
    i18nManager.useConfiguredLanguage(Config.appLanguage);

    MenuManager.refreshMenu();

    ipcMain.emit('update-dict');

    // handle permission requests
    // - approve if a supported permission type and the request comes from the renderer or one of the defined servers
    defaultSession.setPermissionRequestHandler(PermissionsManager.handlePermissionRequest);

    if (wasUpdated(AppVersionManager.lastAppVersion)) {
        clearAppCache();
    }
    AppVersionManager.lastAppVersion = app.getVersion();

    handleMainWindowIsShown();

    // The metrics won't start collecting for another minute
    // so we can assume if we start now everything should be loaded by the time we're done
    PerformanceMonitor.init();
}

function onUserActivityStatus(status: {
    userIsActive: boolean;
    idleTime: number;
    isSystemEvent: boolean;
}) {
    log.debug('UserActivityMonitor.on(status)', {status});
    WebContentsManager.sendToAllViews(USER_ACTIVITY_UPDATE, status.userIsActive, status.idleTime, status.isSystemEvent);
}
