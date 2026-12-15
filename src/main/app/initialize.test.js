// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import path from 'path';

import {app, session} from 'electron';

import NavigationManager from 'app/navigationManager';
import {SERVER_ADDED, SERVER_PRE_AUTH_SECRET_CHANGED, SERVER_URL_CHANGED} from 'common/communication';
import Config from 'common/config';
import parseArgs from 'main/ParseArgs';
import LocalNetworkAccessManager from 'main/security/localNetworkAccess';

import {initialize} from './initialize';
import {clearAppCache, getDeeplinkingURL, updateServerInfos, wasUpdated} from './utils';

jest.mock('fs', () => ({
    accessSync: jest.fn(),
    existsSync: jest.fn().mockReturnValue(false),
    mkdirSync: jest.fn(),
    readFile: jest.fn(),
    readFileSync: jest.fn().mockImplementation((text) => text),
    unlinkSync: jest.fn(),
    writeFile: jest.fn(),
    writeFileSync: jest.fn(),
}));

jest.mock('path', () => {
    const original = jest.requireActual('path');
    return {
        ...original,
        dirname: jest.fn().mockImplementation((p) => p),
        resolve: jest.fn(),
    };
});

jest.mock('electron', () => ({
    app: {
        on: jest.fn(),
        handle: jest.fn(),
        exit: jest.fn(),
        getPath: jest.fn(),
        setPath: jest.fn(),
        disableHardwareAcceleration: jest.fn(),
        enableSandbox: jest.fn(),
        requestSingleInstanceLock: jest.fn(),
        setAsDefaultProtocolClient: jest.fn(),
        setAppUserModelId: jest.fn(),
        getVersion: jest.fn(),
        whenReady: jest.fn(),
        getLocale: jest.fn(),
        getLocaleCountryCode: jest.fn(),
    },
    ipcMain: {
        on: jest.fn(),
        handle: jest.fn(),
        emit: jest.fn(),
        removeHandler: jest.fn(),
        removeListener: jest.fn(),
    },
    nativeTheme: {
        on: jest.fn(),
    },
    screen: {
        on: jest.fn(),
    },
    session: {
        defaultSession: {
            webRequest: {
                onBeforeRequest: jest.fn(),
                onHeadersReceived: jest.fn(),
                onBeforeSendHeaders: jest.fn(),
            },
            setSpellCheckerDictionaryDownloadURL: jest.fn(),
            setPermissionRequestHandler: jest.fn(),
            on: jest.fn(),
            allowNTLMCredentialsForDomains: jest.fn(),
        },
        fromPartition: jest.fn(),
    },
    protocol: {
        registerSchemesAsPrivileged: jest.fn(),
        handle: jest.fn(),
    },
}));
jest.mock('main/performanceMonitor', () => ({
    init: jest.fn(),
}));
jest.mock('main/i18nManager', () => ({
    localizeMessage: jest.fn(),
    useConfiguredLanguage: jest.fn(),
}));
jest.mock('main/secureStorage', () => ({
    setSecret: jest.fn(),
    deleteSecret: jest.fn(),
    getSecret: jest.fn(),
    initializeCache: jest.fn(),
    handleSecureStorageGet: jest.fn(),
}));

jest.mock('electron-devtools-installer', () => {
    return () => ({
        REACT_DEVELOPER_TOOLS: 'react-developer-tools',
    });
});

const isDev = false;
jest.mock('electron-is-dev', () => isDev);

jest.mock('common/constants', () => {
    const original = jest.requireActual('common/constants');
    return {
        ...original,
        MATTERMOST_PROTOCOL: 'mattermost',
    };
});

jest.mock('app/serverHub', () => ({
    init: jest.fn(),
}));
jest.mock('common/config', () => ({
    once: jest.fn(),
    on: jest.fn(),
    init: jest.fn(),
    initRegistry: jest.fn(),
}));

jest.mock('main/security/allowProtocolDialog', () => ({
    init: jest.fn(),
}));
jest.mock('main/security/localNetworkAccess', () => {
    const actual = jest.requireActual('main/security/localNetworkAccess');
    return {
        __esModule: true,
        ...actual,
        default: actual.default,
    };
});
jest.mock('main/app/app', () => ({}));
jest.mock('main/app/config', () => ({
    handleConfigUpdate: jest.fn(),
    handleUpdateTheme: jest.fn(),
}));
jest.mock('main/e2e/appReady', () => ({
    registerMainWindowE2EReadiness: jest.fn(),
}));
jest.mock('main/app/intercom', () => ({
    handleMainWindowIsShown: jest.fn(),
}));
jest.mock('main/app/utils', () => ({
    clearAppCache: jest.fn(),
    getDeeplinkingURL: jest.fn(),
    handleUpdateMenuEvent: jest.fn(),
    shouldShowTrayIcon: jest.fn(),
    updateSpellCheckerLocales: jest.fn(),
    wasUpdated: jest.fn(),
    initCookieManager: jest.fn(),
    updateServerInfos: jest.fn(),
}));
jest.mock('common/appState', () => ({
    on: jest.fn(),
}));
jest.mock('main/AppVersionManager', () => ({}));
jest.mock('main/AutoLauncher', () => ({
    upgradeAutoLaunch: jest.fn(),
}));
jest.mock('main/updateNotifier', () => ({}));
jest.mock('app/system/badge', () => ({
    setupBadge: jest.fn(),
    setBadgeTestRecorder: jest.fn(),
    setUnreadBadgeSetting: jest.fn(),
}));
jest.mock('main/CriticalErrorHandler', () => ({
    init: jest.fn(),
}));
jest.mock('main/notifications', () => ({
    displayDownloadCompleted: jest.fn(),
    getDoNotDisturb: jest.fn(),
}));
jest.mock('main/ParseArgs', () => jest.fn());
jest.mock('app/system/tray/tray', () => ({
    refreshImages: jest.fn(),
    setup: jest.fn(),
}));
jest.mock('main/UserActivityMonitor', () => ({
    on: jest.fn(),
    startMonitoring: jest.fn(),
}));
jest.mock('app/callsWidgetWindow', () => ({}));
jest.mock('app/mainWindow/mainWindow', () => ({
    get: jest.fn(),
    show: jest.fn(),
    sendToRenderer: jest.fn(),
    on: jest.fn(),
}));
jest.mock('app/mainWindow/modals/messageModal', () => ({
    __esModule: true,
    default: {
        showMessageModal: jest.fn(),
        showErrorModal: jest.fn(),
    },
}));

jest.mock('app/views/webContentsManager', () => ({
    on: jest.fn(),
    getServerURLByViewId: jest.fn(),
    getViewByWebContentsId: jest.fn(),
}));

jest.mock('app/navigationManager', () => ({
    on: jest.fn(),
    openLinkInPrimaryTab: jest.fn(),
    init: jest.fn(),
}));

jest.mock('app/tabs/tabManager', () => ({
    on: jest.fn(),
}));

jest.mock('app/windows/popoutManager', () => ({
    __esModule: true,
    default: {},
}));

jest.mock('main/developerMode', () => ({
    on: jest.fn(),
    switchOff: jest.fn(),
}));

jest.mock('common/servers/serverManager', () => ({
    init: jest.fn(),
    on: jest.fn(),
    off: jest.fn(),
    getAllServers: jest.fn(() => []),
}));

jest.mock('common/views/viewManager', () => ({
    handleDeepLink: jest.fn(),
    on: jest.fn(),
}));

jest.mock('app/menus', () => ({
    refreshMenu: jest.fn(),
}));
jest.mock('app/menus/tray', () => ({
    __esModule: true,
    default: jest.fn(() => ({items: []})),
}));

jest.mock('main/security/preAuthManager', () => ({
    handlePreAuthSecret: jest.fn(),
    injectPreAuthSecret: jest.fn(() => ({})),
    loadPreAuthSecretForServer: jest.fn(),
    preAuthHeaderOnHeadersReceivedHander: jest.fn(),
}));
jest.mock('main/sessionAttributes/sessionAttributesManager', () => ({
    injectHeader: jest.fn(() => ({})),
}));
jest.mock('main/sentryHandler', () => ({
    init: jest.fn(),
}));

const originalProcess = process;
describe('main/app/initialize', () => {
    beforeAll(() => {
        global.process = {
            ...originalProcess,
            on: jest.fn(),
            chdir: jest.fn(),
            cwd: jest.fn().mockImplementation((text) => text),
        };
    });
    beforeEach(() => {
        parseArgs.mockReturnValue({});
        Config.once.mockImplementation((event, cb) => {
            if (event === 'update') {
                cb();
            }
        });
        Config.data = {};
        app.whenReady.mockResolvedValue();
        app.requestSingleInstanceLock.mockReturnValue(true);
        app.getPath.mockImplementation((p) => `/basedir/${p}`);
        session.fromPartition.mockImplementation((partition) => {
            if (partition === 'server-validation') {
                return {
                    webRequest: {
                        onHeadersReceived: jest.fn(),
                    },
                };
            }
            return session.defaultSession;
        });
    });

    afterEach(() => {
        jest.resetAllMocks();
        delete Config.data;
    });

    afterAll(() => {
        global.process = originalProcess;
    });

    it('should initialize without errors', async () => {
        await initialize();
    });

    describe('initializeArgs', () => {
        it('should set datadir when specified', async () => {
            path.resolve.mockImplementation((p) => `/basedir${p}`);
            parseArgs.mockReturnValue({
                dataDir: '/some/dir',
            });
            await initialize();
            expect(app.setPath).toHaveBeenCalledWith('userData', '/basedir/some/dir');
        });
    });

    describe('initializeConfig', () => {
        it('should disable hardware acceleration when specified', async () => {
            Config.enableHardwareAcceleration = false;
            await initialize();
            expect(app.disableHardwareAcceleration).toHaveBeenCalled();
        });
    });

    describe('initializeBeforeAppReady', () => {
        it('should exit the app when single instance lock fails', () => {
            app.requestSingleInstanceLock.mockReturnValue(false);
        });
    });

    describe('initializeAfterAppReady', () => {
        if (process.platform !== 'darwin') {
            it('should set spell checker URL if applicable', async () => {
                Config.spellCheckerURL = 'http://server-1.com';
                await initialize();
                expect(session.defaultSession.setSpellCheckerDictionaryDownloadURL).toHaveBeenCalledWith('http://server-1.com/');
            });
        }

        it('should clear app cache if last version opened was older', async () => {
            wasUpdated.mockReturnValue(true);
            await initialize();
            expect(clearAppCache).toHaveBeenCalled();
        });

        it('should perform deeplink on win32', async () => {
            getDeeplinkingURL.mockReturnValue('mattermost://server-1.com');
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'argv', {
                value: ['mattermost', 'mattermost://server-1.com'],
            });
            Object.defineProperty(process, 'platform', {
                value: 'win32',
            });

            await initialize();
            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });

            expect(NavigationManager.openLinkInPrimaryTab).toHaveBeenCalledWith('mattermost://server-1.com');
        });

        describe('local network request filter (onBeforeRequest)', () => {
            const SERVER_WEBCONTENTS_ID = 1;

            const getRegisteredHandler = async () => {
                const ServerManager = jest.requireMock('common/servers/serverManager');
                const mockedLocalNetworkAccessManager = jest.mocked(LocalNetworkAccessManager);
                ServerManager.getAllServers.mockReturnValue([{url: new URL('http://127.0.0.1:8065')}]);
                mockedLocalNetworkAccessManager.clear();
                mockedLocalNetworkAccessManager.registerWebContents({id: SERVER_WEBCONTENTS_ID});
                await initialize();
                const calls = session.defaultSession.webRequest.onBeforeRequest.mock.calls;
                return calls[calls.length - 1][0];
            };

            it('cancels server-view requests to local/private targets (via webContentsId)', async () => {
                const handler = await getRegisteredHandler();
                const callback = jest.fn();

                await handler({url: 'http://127.0.0.1:7777/secret', webContentsId: SERVER_WEBCONTENTS_ID, resourceType: 'xhr'}, callback);

                expect(callback).toHaveBeenCalledWith({cancel: true});
            });

            it('allows requests to the configured server origin', async () => {
                const handler = await getRegisteredHandler();
                const callback = jest.fn();

                await handler({url: 'http://127.0.0.1:8065/api/v4/system/ping', webContentsId: SERVER_WEBCONTENTS_ID, resourceType: 'xhr'}, callback);

                expect(callback).toHaveBeenCalledWith({});
            });

            it('does not cancel requests from non-server web contents', async () => {
                const handler = await getRegisteredHandler();
                const callback = jest.fn();

                await handler({url: 'http://127.0.0.1:7777/secret', webContentsId: 999, resourceType: 'xhr'}, callback);

                expect(callback).toHaveBeenCalledWith({});
            });

            it('cancels unowned requests to local/private targets', async () => {
                const handler = await getRegisteredHandler();
                const callback = jest.fn();

                await handler({url: 'http://127.0.0.1:7777/secret', resourceType: 'xhr'}, callback);

                expect(callback).toHaveBeenCalledWith({cancel: true});
            });

            it('cancels the request when the policy check rejects', async () => {
                const handler = await getRegisteredHandler();
                const spy = jest.spyOn(jest.mocked(LocalNetworkAccessManager), 'shouldCancelLocalNetworkRequest').mockRejectedValueOnce(new Error('boom'));
                const callback = jest.fn();

                await handler({url: 'http://127.0.0.1:7777/secret', webContentsId: SERVER_WEBCONTENTS_ID, resourceType: 'xhr'}, callback);
                spy.mockRestore();

                expect(callback).toHaveBeenCalledTimes(1);
                expect(callback).toHaveBeenCalledWith({cancel: true});
            });

            it('cancels the request when the policy check throws synchronously', async () => {
                const handler = await getRegisteredHandler();
                const spy = jest.spyOn(jest.mocked(LocalNetworkAccessManager), 'shouldCancelLocalNetworkRequest').mockImplementationOnce(() => {
                    throw new Error('boom');
                });
                const callback = jest.fn();

                await handler({url: 'https://example.com/', webContentsId: SERVER_WEBCONTENTS_ID, resourceType: 'xhr'}, callback);
                spy.mockRestore();

                expect(callback).toHaveBeenCalledTimes(1);
                expect(callback).toHaveBeenCalledWith({cancel: true});
            });

            it('cancels server-view requests to local targets with oversized or NULL-containing URLs', async () => {
                const handler = await getRegisteredHandler();
                const callback = jest.fn();

                await handler({url: `http://127.0.0.1:7777/?q=${'x'.repeat(8192)}`, webContentsId: SERVER_WEBCONTENTS_ID, resourceType: 'xhr'}, callback);
                await handler({url: 'http://127.0.0.1:7777/?x=%00', webContentsId: SERVER_WEBCONTENTS_ID, resourceType: 'xhr'}, callback);

                expect(callback).toHaveBeenNthCalledWith(1, {cancel: true});
                expect(callback).toHaveBeenNthCalledWith(2, {cancel: true});
            });
        });

        describe('server info refresh listeners', () => {
            const collectUnhandledRejections = async (fn) => {
                const reasons = [];
                const listener = (reason) => reasons.push(reason);
                originalProcess.on('unhandledRejection', listener);
                try {
                    fn();
                    await new Promise((resolve) => originalProcess.nextTick(resolve));
                    await new Promise((resolve) => setImmediate(resolve));
                    await new Promise((resolve) => setImmediate(resolve));
                } finally {
                    originalProcess.off('unhandledRejection', listener);
                }
                return reasons;
            };

            it.each([
                ['SERVER_ADDED', SERVER_ADDED],
                ['SERVER_URL_CHANGED', SERVER_URL_CHANGED],
                ['SERVER_PRE_AUTH_SECRET_CHANGED', SERVER_PRE_AUTH_SECRET_CHANGED],
            ])('should handle a rejected server info update from the %s listener', async (_, event) => {
                const ServerManager = jest.requireMock('common/servers/serverManager');
                ServerManager.getServer = jest.fn(() => ({id: 'server-1', url: new URL('http://server-1.com')}));
                const error = new Error('server info update failed');
                updateServerInfos.mockImplementation(() => Promise.reject(error));

                await initialize();

                const listeners = ServerManager.on.mock.calls.
                    filter(([name, handler]) => name === event && handler !== jest.requireMock('main/security/preAuthManager').loadPreAuthSecretForServer).
                    map(([, handler]) => handler);
                expect(listeners.length).toBeGreaterThan(0);

                const reasons = await collectUnhandledRejections(() => {
                    listeners.forEach((handler) => handler('server-1'));
                });

                expect(updateServerInfos).toHaveBeenCalled();
                expect(reasons).not.toContain(error);
            });
        });
    });
});
