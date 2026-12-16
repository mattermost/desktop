// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {
    WebContents,
    Event,
    Session,
    WebContentsWillNavigateEventParams,
    WebContentsWillRedirectEventParams,
} from 'electron';
import {BrowserWindow, session} from 'electron';

import CallsWidgetWindow from 'app/callsWidgetWindow';
import MainWindow from 'app/mainWindow/mainWindow';
import NavigationManager from 'app/navigationManager';
import PluginsPopUpsManager from 'app/views/pluginsPopUps';
import WebContentsManager from 'app/views/webContentsManager';
import Config from 'common/config';
import {Logger} from 'common/log';
import ServerManager from 'common/servers/serverManager';
import {
    isAdminUrl,
    isCallsPopOutURL,
    isChannelExportUrl,
    isHelpUrl,
    isImageProxyUrl,
    isInternalURL,
    isLoginUrl,
    isManagedResource,
    isPluginUrl,
    isPublicFilesUrl,
    isTeamUrl,
    parseURL,
} from 'common/utils/url';
import ViewManager from 'common/views/viewManager';
import ContextMenu from 'main/contextMenu';
import NotificationManager from 'main/notifications';
import allowProtocolDialog from 'main/security/allowProtocolDialog';
import LocalNetworkAccessManager from 'main/security/localNetworkAccess';
import {requestPluginAuthHandoff} from 'main/server/serverAPI';
import {composeUserAgent, openExternalSafely} from 'main/utils';

import {generateHandleConsoleMessage, generateWillFrameNavigate, isCustomProtocol, isMattermostProtocol, showInvalidLinkModal} from './webContentEventsCommon';

const log = new Logger('WebContentsEventManager');

export class WebContentsEventManager {
    listeners: Record<number, () => void>;
    popupWindow?: {win: BrowserWindow; serverURL?: URL; contextMenu?: ContextMenu};

    constructor() {
        this.listeners = {};
    }

    private log = (webContentsId?: number) => {
        if (!webContentsId) {
            return log;
        }

        const view = WebContentsManager.getViewByWebContentsId(webContentsId);
        if (!view) {
            return log;
        }

        return ViewManager.getViewLog(view.id, 'WebContentsEventManager');
    };

    private isTrustedPopupWindow = (webContentsId: number) => {
        if (!this.popupWindow) {
            return false;
        }
        return webContentsId === this.popupWindow.win.webContents.id;
    };

    private getServerURLFromWebContentsId = (webContentsId: number) => {
        if (this.popupWindow && webContentsId === this.popupWindow.win.webContents.id) {
            return this.popupWindow.serverURL;
        }

        if (CallsWidgetWindow.isCallsWidget(webContentsId)) {
            return CallsWidgetWindow.getViewURL();
        }

        const view = WebContentsManager.getViewByWebContentsId(webContentsId);
        if (!view) {
            return undefined;
        }
        const server = ServerManager.getServer(view.serverId);
        if (!server) {
            return undefined;
        }
        return server.url;
    };

    private generateWillNavigate = (webContentsId: number) => {
        return (event: Event<WebContentsWillNavigateEventParams>, url?: string) => {
            this.log(webContentsId).debug('will-navigate');

            const navigationURL = url || event.url;
            const parsedURL = parseURL(navigationURL);
            if (!parsedURL) {
                this.log(webContentsId).warn(`Prevented navigation to invalid URL: ${navigationURL}`);
                event.preventDefault();
                return;
            }

            const serverURL = this.getServerURLFromWebContentsId(webContentsId);

            if (serverURL && (isTeamUrl(serverURL, parsedURL) || isAdminUrl(serverURL, parsedURL) || isLoginUrl(serverURL, parsedURL) || this.isTrustedPopupWindow(webContentsId))) {
                return;
            }

            if (serverURL && isChannelExportUrl(serverURL, parsedURL)) {
                return;
            }

            if (parsedURL.protocol === 'mailto:') {
                return;
            }

            const callID = CallsWidgetWindow.callID;
            if (serverURL && callID && isCallsPopOutURL(serverURL, parsedURL, callID, CallsWidgetWindow.pluginID)) {
                return;
            }

            if (isCustomProtocol(parsedURL)) {
                allowProtocolDialog.handleDialogEvent(navigationURL, WebContentsManager.getViewByWebContentsId(webContentsId)?.serverId).catch((err) => {
                    this.log(webContentsId).warn('Error handling custom protocol dialog', err);
                });
                event.preventDefault();
                return;
            }

            this.log(webContentsId).info('Prevented desktop from navigating to external URL');
            event.preventDefault();
        };
    };

    private denyNewWindow = (): {action: 'deny' | 'allow'} => {
        this.log().warn('Prevented popup window from opening a new window');
        return {action: 'deny'};
    };

    private openPopupWindow = (serverURL: URL, serializedURL: string, spellcheck: boolean | undefined, useComposedUserAgent: boolean) => {
        let popup: BrowserWindow;
        if (this.popupWindow) {
            this.popupWindow.win.once('ready-to-show', () => {
                this.popupWindow?.win.show();
            });
            popup = this.popupWindow.win;
        } else {
            this.popupWindow = {
                win: new BrowserWindow({
                    backgroundColor: '#fff', // prevents blurry text: https://electronjs.org/docs/faq#the-font-looks-blurry-what-is-this-and-what-can-i-do
                    parent: MainWindow.get(),
                    show: false,
                    center: true,
                    webPreferences: {
                        spellcheck: (typeof spellcheck === 'undefined' ? true : spellcheck),
                    },
                }),
                serverURL,
            };

            popup = this.popupWindow.win;
            LocalNetworkAccessManager.registerWebContents(popup.webContents);
            popup.webContents.on('will-redirect', (event, url) => {
                const parsedURL = parseURL(url);
                if (!parsedURL) {
                    event.preventDefault();
                    return;
                }

                if (isInternalURL(serverURL, parsedURL) && !isPluginUrl(serverURL, parsedURL) && !isManagedResource(serverURL, parsedURL)) {
                    event.preventDefault();
                }
            });
            popup.webContents.on('will-navigate', this.generateWillNavigate(popup.webContents.id));
            popup.webContents.on('will-frame-navigate', generateWillFrameNavigate(this.log(popup.webContents.id)));
            popup.webContents.setWindowOpenHandler(this.denyNewWindow);
            const popupWebContentsId = popup.webContents.id;
            popup.once('closed', () => {
                LocalNetworkAccessManager.unregisterWebContents(popupWebContentsId);
                if (this.popupWindow?.contextMenu) {
                    this.popupWindow.contextMenu.dispose();
                }
                this.popupWindow = undefined;
            });

            this.popupWindow.contextMenu = new ContextMenu({}, popup);
            this.popupWindow.contextMenu.reload();
        }

        popup.once('ready-to-show', () => popup.show());

        if (useComposedUserAgent) {
            // Legacy fallback for servers without plugin auth handoff so Google OAuth
            // in the popup window continues to work.
            popup.loadURL(serializedURL, {
                userAgent: composeUserAgent(),
            });
        } else {
            popup.loadURL(serializedURL);
        }
    };

    private generateNewWindowListener = (webContentsId: number, spellcheck?: boolean, requestSession?: Session) => {
        return (details: Electron.HandlerDetails): {action: 'deny' | 'allow'} => {
            this.log(webContentsId).debug('new-window');

            const parsedURL = parseURL(details.url);
            if (!parsedURL) {
                this.log(webContentsId).warn(`Ignoring invalid URL: ${details.url}`);
                showInvalidLinkModal();
                return {action: 'deny'};
            }

            // Dev tools case
            if (parsedURL.protocol === 'devtools:') {
                return {action: 'allow'};
            }

            // Allow plugins to open blank popup windows.
            if (parsedURL.toString() === 'about:blank') {
                return PluginsPopUpsManager.handleNewWindow(webContentsId, details);
            }

            // Check for mattermost protocol - handle internally
            if (isMattermostProtocol(parsedURL)) {
                NavigationManager.openLinkInNewTab(parsedURL);
                return {action: 'deny'};
            }

            // Check for other custom protocols
            if (isCustomProtocol(parsedURL)) {
                allowProtocolDialog.handleDialogEvent(details.url, WebContentsManager.getViewByWebContentsId(webContentsId)?.serverId).catch((err) => {
                    this.log(webContentsId).warn('Error handling custom protocol dialog', err);
                });
                return {action: 'deny'};
            }

            const serializedURL = parsedURL.toString();

            const serverURL = this.getServerURLFromWebContentsId(webContentsId);
            if (!serverURL) {
                openExternalSafely(serializedURL, showInvalidLinkModal);
                return {action: 'deny'};
            }

            // Public download links case
            // we are going to mimic the browser and just pop a new browser window for public links
            if (isPublicFilesUrl(serverURL, parsedURL)) {
                openExternalSafely(serializedURL, showInvalidLinkModal);
                return {action: 'deny'};
            }

            // Image proxy case
            if (isImageProxyUrl(serverURL, parsedURL)) {
                openExternalSafely(serializedURL, showInvalidLinkModal);
                return {action: 'deny'};
            }

            if (isHelpUrl(serverURL, parsedURL)) {
                // Help links case
                // continue to open special case internal urls in default browser
                openExternalSafely(serializedURL, showInvalidLinkModal);
                return {action: 'deny'};
            }

            if (isTeamUrl(serverURL, parsedURL, true)) {
                NavigationManager.openLinkInNewTab(parsedURL);
                return {action: 'deny'};
            }
            if (isAdminUrl(serverURL, parsedURL)) {
                this.log(webContentsId).info('Admin console page detected, preventing new window');
                return {action: 'deny'};
            }
            if (this.popupWindow && this.popupWindow.win.webContents.getURL() === serializedURL) {
                this.log(webContentsId).info('Popup window already open at provided URL');
                return {action: 'deny'};
            }

            // TODO: move popups to its own and have more than one.
            if (isPluginUrl(serverURL, parsedURL) && !isManagedResource(serverURL, parsedURL) && !isChannelExportUrl(serverURL, parsedURL)) {
                const view = WebContentsManager.getViewByWebContentsId(webContentsId);
                const server = view ? ServerManager.getServer(view.serverId) : undefined;
                const remoteInfo = view ? ServerManager.getRemoteInfo(view.serverId) : undefined;

                if (remoteInfo && remoteInfo.pluginAuthHandoffEnabled === false) {
                    this.log(webContentsId).debug('Server does not advertise plugin auth handoff support, falling back to popup window');
                    this.openPopupWindow(serverURL, serializedURL, spellcheck, true);
                    return {action: 'deny'};
                }

                const isHandoffCapable = remoteInfo?.pluginAuthHandoffEnabled === true;
                const targetPath = `${parsedURL.pathname}${parsedURL.search}`;
                const handoffSession = requestSession ?? view?.getWebContentsView?.()?.webContents?.session ?? session.defaultSession;

                requestPluginAuthHandoff(serverURL, targetPath, handoffSession).
                    then(async (handoffURL) => {
                        let failed = false;
                        await openExternalSafely(handoffURL.toString(), () => {
                            failed = true;
                            showInvalidLinkModal();
                        });
                        if (!failed) {
                            NotificationManager.displayPluginAuthHandoff(server?.name);
                        }
                    }).
                    catch((err) => {
                        this.log(webContentsId).warn('Plugin auth handoff unavailable, falling back to popup window', err);
                        this.openPopupWindow(serverURL, serializedURL, spellcheck, !isHandoffCapable);
                    });

                return {action: 'deny'};
            }

            if (isManagedResource(serverURL, parsedURL) || isChannelExportUrl(serverURL, parsedURL)) {
                this.openPopupWindow(serverURL, serializedURL, spellcheck, !isManagedResource(serverURL, parsedURL));
                return {action: 'deny'};
            }

            const otherServerURL = ServerManager.lookupServerByURL(parsedURL);
            if (otherServerURL && isTeamUrl(otherServerURL.url, parsedURL, true)) {
                NavigationManager.openLinkInNewTab(parsedURL);
                return {action: 'deny'};
            }

            // If all else fails, just open externally
            openExternalSafely(serializedURL, showInvalidLinkModal);
            return {action: 'deny'};
        };
    };

    removeWebContentsListeners = (id: number) => {
        if (this.listeners[id]) {
            this.listeners[id]();
        }
    };

    addWebContentsEventListeners = (
        contents: WebContents,
        addListeners?: (contents: WebContents) => void,
        removeListeners?: (contents: WebContents) => void,
    ) => {
        if (this.listeners[contents.id]) {
            this.removeWebContentsListeners(contents.id);
        }

        const willNavigate = this.generateWillNavigate(contents.id);
        const willFrameNavigate = generateWillFrameNavigate(this.log(contents.id));

        // Unlike will-navigate, will-redirect fires for subframes as well, so each frame
        // type needs to be evaluated against its own policy.
        const willRedirect = (event: Event<WebContentsWillRedirectEventParams>, url?: string) => {
            if (event.isMainFrame) {
                willNavigate(event, url);
            } else {
                willFrameNavigate(event);
            }
        };

        contents.on('will-navigate', willNavigate);
        contents.on('will-frame-navigate', willFrameNavigate);
        contents.on('will-redirect', willRedirect);

        const spellcheck = Config.useSpellChecker;
        const newWindow = this.generateNewWindowListener(contents.id, spellcheck, contents.session);
        contents.setWindowOpenHandler(newWindow);

        // Defer handling of new popup windows to PluginsPopUpsManager. These still need to be
        // previously allowed from generateNewWindowListener through PluginsPopUpsManager.handleNewWindow.
        contents.on('did-create-window', PluginsPopUpsManager.generateHandleCreateWindow(contents.id));

        const consoleMessage = generateHandleConsoleMessage(this.log(contents.id));
        contents.on('console-message', consoleMessage);

        addListeners?.(contents);

        const removeWebContentsListeners = () => {
            try {
                contents.removeListener('will-navigate', willNavigate);
                contents.removeListener('will-frame-navigate', willFrameNavigate);
                contents.removeListener('will-redirect', willRedirect);
                contents.removeListener('console-message', consoleMessage);
                removeListeners?.(contents);
            } catch (e) {
                this.log(contents.id).error(`Error while trying to detach listeners, this might be ok if the process crashed: ${e}`);
            }
        };

        this.listeners[contents.id] = removeWebContentsListeners;
        contents.once('render-process-gone', (event, details) => {
            if (details.reason !== 'clean-exit') {
                this.log(contents.id).error('Renderer process for a webcontent is no longer available:', details.reason);
            }
            removeWebContentsListeners();
        });
    };
}

const webContentsEventManager = new WebContentsEventManager();
export default webContentsEventManager;
