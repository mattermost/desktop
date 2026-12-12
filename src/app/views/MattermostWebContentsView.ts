// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {type BrowserWindow, WebContentsView, app, ipcMain} from 'electron';
import type {WebContentsViewConstructorOptions, Event} from 'electron/main';
import type {Options} from 'electron-context-menu';
import {EventEmitter} from 'events';
import semver from 'semver';

import NavigationManager from 'app/navigationManager';
import AppState from 'common/appState';
import {
    LOAD_RETRY,
    LOAD_SUCCESS,
    LOAD_FAILED,
    UPDATE_TARGET_URL,
    LOADSCREEN_END,
    BROWSER_HISTORY_STATUS_UPDATED,
    CLOSE_SERVERS_DROPDOWN,
    CLOSE_DOWNLOADS_DROPDOWN,
    LOAD_INCOMPATIBLE_SERVER,
    SERVER_URL_CHANGED,
    BROWSER_HISTORY_PUSH,
    RELOAD_VIEW,
    UPDATE_SHORTCUT_MENU,
} from 'common/communication';
import type {Logger} from 'common/log';
import ServerManager from 'common/servers/serverManager';
import {RELOAD_INTERVAL, MAX_SERVER_RETRIES, SECOND, MAX_LOADING_SCREEN_SECONDS} from 'common/utils/constants';
import {isInternalURL, parseURL} from 'common/utils/url';
import {type MattermostView} from 'common/views/MattermostView';
import ViewManager from 'common/views/viewManager';
import {updateServerInfos} from 'main/app/utils';
import DeveloperMode from 'main/developerMode';
import {localizeMessage} from 'main/i18nManager';
import performanceMonitor from 'main/performanceMonitor';
import LocalNetworkAccessManager from 'main/security/localNetworkAccess';
import {getServerAPI} from 'main/server/serverAPI';

import WebContentsEventManager from './webContentEvents';

import ContextMenu from '../../main/contextMenu';
import {getWindowBoundaries, getLocalPreload, composeUserAgent} from '../../main/utils';

enum Status {
    LOADING,
    READY,
    WAITING_MM,
    ERROR = -1,
}
export class MattermostWebContentsView extends EventEmitter {
    private view: MattermostView;
    private parentWindow: BrowserWindow;

    private log: Logger;
    private webContentsView: WebContentsView;
    private cachedWebContentsId: number;
    private atRoot: boolean;
    private options: WebContentsViewConstructorOptions;
    private removeLoading?: NodeJS.Timeout;
    private contextMenu?: ContextMenu;
    private status?: Status;
    private retryLoad?: NodeJS.Timeout;
    private maxRetries: number;
    private altPressStatus: boolean;
    private lastPath?: string;

    constructor(view: MattermostView, options: WebContentsViewConstructorOptions, parentWindow: BrowserWindow) {
        super();
        this.view = view;
        this.parentWindow = parentWindow;

        const preload = getLocalPreload('externalAPI.js');
        this.options = Object.assign({}, options);
        this.options.webPreferences = {
            preload: DeveloperMode.get('browserOnly') ? undefined : preload,
            additionalArguments: [
                `version=${app.getVersion()}`,
                `appName=${app.name}`,
            ],
            ...options.webPreferences,
        };
        this.atRoot = true;
        this.webContentsView = new WebContentsView(this.options);
        this.cachedWebContentsId = this.webContentsView.webContents.id;
        LocalNetworkAccessManager.registerWebContents(this.webContentsView.webContents);
        this.resetLoadingStatus();

        this.log = ViewManager.getViewLog(this.id, 'MattermostWebContentsView');
        this.log.verbose('View created', this.id, this.view.title);

        this.webContentsView.webContents.on('update-target-url', this.handleUpdateTarget);
        this.webContentsView.webContents.on('input-event', (_, inputEvent) => {
            if (inputEvent.type === 'mouseDown') {
                ipcMain.emit(CLOSE_SERVERS_DROPDOWN);
                ipcMain.emit(CLOSE_DOWNLOADS_DROPDOWN);
            }
        });
        this.webContentsView.webContents.on('did-navigate-in-page', this.handleDidNavigateInPage);
        this.webContentsView.webContents.on('page-title-updated', (_, newTitle) => this.handlePageTitleUpdated(newTitle));
        this.webContentsView.webContents.on('devtools-focused', this.emitShortcutMenuUpdate);
        this.webContentsView.webContents.on('devtools-closed', this.emitShortcutMenuUpdate);

        if (!DeveloperMode.get('disableContextMenu')) {
            this.contextMenu = new ContextMenu(this.generateContextMenu(), this.webContentsView.webContents);
        }
        this.maxRetries = MAX_SERVER_RETRIES;

        this.altPressStatus = false;

        this.parentWindow.on('blur', this.handleAltBlur);

        ServerManager.on(SERVER_URL_CHANGED, this.handleServerWasModified);
    }

    get id() {
        return this.view.id;
    }
    get serverId() {
        return this.view.serverId;
    }
    get parentViewId() {
        return this.view.parentViewId;
    }
    get isAtRoot() {
        return this.atRoot;
    }
    get currentURL() {
        const url = this.webContents?.getURL();
        return url ? parseURL(url) : undefined;
    }
    get webContentsId() {
        // Cached at construction so it remains valid during and after teardown, when
        // the underlying webContents may already be gone.
        return this.cachedWebContentsId;
    }

    /**
     * Null-safe access to the underlying webContents. Returns undefined once the
     * view has been destroyed (or is mid-teardown), so callers can use optional
     * chaining instead of risking a "Object has been destroyed" / undefined access.
     */
    private get webContents() {
        if (this.isDestroyed()) {
            return undefined;
        }
        return this.webContentsView.webContents;
    }

    getWebContentsView = () => {
        return this.webContentsView;
    };

    goToOffset = (offset: number) => {
        if (this.webContents?.navigationHistory.canGoToOffset(offset)) {
            try {
                this.webContents?.navigationHistory.goToOffset(offset);
                this.updateHistoryButton();
            } catch (error) {
                this.log.error(error);
                this.reload();
            }
        }
    };

    /**
     * A single browser-history push from the main process can be applied more than
     * once by the web app, because `browser-history-push` is delivered to every
     * registered listener and some web app versions end up with several - a plugin
     * that bundles its own copy of the history module registers another one. Each
     * copy performs its own push, leaving consecutive entries for the same URL.
     *
     * Back/forward then has to be clicked once per duplicate to move one page: the
     * step between two identical entries leaves the page where it is, and only
     * renames the tab, because the older entry carries the title captured when it
     * was created. Collapse the duplicates as they appear so the stack matches what
     * the user actually navigated through.
     */
    private collapseDuplicateHistoryEntry = () => {
        const history = this.webContents?.navigationHistory;
        if (!history) {
            return;
        }

        try {
            const activeIndex = history.getActiveIndex();
            if (activeIndex < 1) {
                return;
            }

            const active = history.getEntryAtIndex(activeIndex);
            const previous = history.getEntryAtIndex(activeIndex - 1);
            if (!active || !previous || active.url !== previous.url) {
                return;
            }

            // Removing the entry behind the active one keeps the current page in
            // place; Electron disallows removing the active entry itself.
            history.removeEntryAtIndex(activeIndex - 1);
        } catch (error) {
            this.log.warn('Failed to collapse duplicate history entry', error);
        }
    };

    getBrowserHistoryStatus = () => {
        if (this.currentURL?.toString() === this.view.getLoadingURL()?.toString()) {
            this.webContents?.navigationHistory.clear();
            this.atRoot = true;
        } else {
            this.atRoot = false;
        }

        return {
            canGoBack: this.webContents?.navigationHistory.canGoBack() ?? false,
            canGoForward: this.webContents?.navigationHistory.canGoForward() ?? false,
        };
    };

    updateHistoryButton = () => {
        const {canGoBack, canGoForward} = this.getBrowserHistoryStatus();
        this.webContents?.send(BROWSER_HISTORY_STATUS_UPDATED, canGoBack, canGoForward);
    };

    /**
     * Reports the button state without going through getBrowserHistoryStatus, which
     * clears the whole navigation stack when the current URL is the loading URL.
     * Callers that run after a navigation has committed must use this: at that point
     * getURL() is the new URL, so the clear would fire on an ordinary in-page
     * navigation back to the loading URL and wipe the forward history with it.
     */
    private sendHistoryStatus = () => {
        this.webContents?.send(
            BROWSER_HISTORY_STATUS_UPDATED,
            this.webContents?.navigationHistory.canGoBack() ?? false,
            this.webContents?.navigationHistory.canGoForward() ?? false,
        );
    };

    load = (someURL?: URL | string) => {
        if (this.isDestroyed()) {
            return;
        }

        let loadURL: string;
        if (someURL) {
            const parsedURL = parseURL(someURL);
            if (parsedURL) {
                loadURL = parsedURL.toString();
            } else {
                this.log.error('Cannot parse provided url, using current server url');
                loadURL = this.view.getLoadingURL()?.toString() || '';
            }
        } else {
            loadURL = this.view.getLoadingURL()?.toString() || '';
        }
        this.log.verbose('Loading URL');
        performanceMonitor.registerServerView(`Server ${this.webContentsView.webContents.id}`, this.webContentsView.webContents, this.view.serverId);
        const loading = this.webContentsView.webContents.loadURL(loadURL, {userAgent: composeUserAgent(DeveloperMode.get('browserOnly'))});
        loading.then(this.loadSuccess(loadURL)).catch((err) => {
            if (err.code && err.code.startsWith('ERR_CERT')) {
                this.sendToParentWindow(LOAD_FAILED, this.id, err.toString(), loadURL.toString());
                this.emit(LOAD_FAILED, this.id, err.toString(), loadURL.toString());
                this.log.info(`Invalid certificate, stop retrying until the user decides what to do: ${err}.`);
                this.status = Status.ERROR;
                return;
            }
            if (err.code && err.code.startsWith('ERR_ABORTED')) {
                // If the loading was aborted, we shouldn't be retrying
                return;
            }
            if (err.code && err.code.startsWith('ERR_BLOCKED_BY_CLIENT')) {
                // If the loading was blocked by the client, we should immediately retry
                this.load(loadURL);
                return;
            }
            this.loadRetry(loadURL, err);
        });
    };

    reload = (loadURL?: URL | string) => {
        this.resetLoadingStatus();
        AppState.updateExpired(this.serverId, false);
        this.emit(RELOAD_VIEW, this.id, loadURL);
        this.load(loadURL);
    };

    getBounds = () => {
        return this.webContentsView.getBounds();
    };

    openFind = () => {
        this.webContents?.sendInputEvent({type: 'keyDown', keyCode: 'F', modifiers: [process.platform === 'darwin' ? 'cmd' : 'ctrl', 'shift']});
    };

    setBounds = (boundaries: Electron.Rectangle) => {
        this.webContentsView.setBounds(boundaries);
    };

    destroy = () => {
        // Remove listeners on long-lived emitters first so that any events fired
        // during (or after) teardown can't drive callbacks into a destroyed view.
        ServerManager.off(SERVER_URL_CHANGED, this.handleServerWasModified);
        this.parentWindow.off('blur', this.handleAltBlur);

        AppState.clear(this.id);
        WebContentsEventManager.removeWebContentsListeners(this.webContentsId);
        performanceMonitor.unregisterView(this.webContentsId);
        LocalNetworkAccessManager.unregisterWebContents(this.webContentsId);
        if (this.parentWindow && !this.parentWindow.isDestroyed()) {
            this.parentWindow.contentView.removeChildView(this.webContentsView);
        }
        if (this.contextMenu) {
            this.contextMenu.dispose();
        }
        this.webContents?.close();

        if (this.retryLoad) {
            clearTimeout(this.retryLoad);
        }
        if (this.removeLoading) {
            clearTimeout(this.removeLoading);
        }
    };

    updateParentWindow = (window: BrowserWindow) => {
        this.parentWindow.off('blur', this.handleAltBlur);
        this.parentWindow = window;
        this.parentWindow.on('blur', this.handleAltBlur);
    };

    /**
     * Status hooks
     */

    resetLoadingStatus = () => {
        if (this.status !== Status.LOADING) { // if it's already loading, don't touch anything
            clearTimeout(this.retryLoad);
            delete this.retryLoad;
            this.status = Status.LOADING;
            this.maxRetries = MAX_SERVER_RETRIES;
        }
    };

    isReady = () => {
        return this.status === Status.READY;
    };

    isErrored = () => {
        return this.status === Status.ERROR;
    };

    needsLoadingScreen = () => {
        return !(this.status === Status.READY || this.status === Status.ERROR);
    };

    setInitialized = (timedout?: boolean) => {
        this.status = Status.READY;
        this.emit(LOADSCREEN_END, this.id);

        if (timedout) {
            this.log.verbose('timeout expired will show the browserview');
        }
        clearTimeout(this.removeLoading);
        delete this.removeLoading;
    };

    setLastPath = (path: string) => {
        this.lastPath = path;
    };

    useLastPath = () => {
        if (this.lastPath) {
            if (ViewManager.isPrimaryView(this.view.id)) {
                this.webContents?.send(BROWSER_HISTORY_PUSH, this.lastPath);
            } else {
                const pathToPush = this.lastPath;
                this.webContents?.once('did-finish-load', () => {
                    this.webContents?.send(BROWSER_HISTORY_PUSH, pathToPush);
                });
                this.webContents?.reload();
            }
            this.lastPath = undefined;
        }
    };

    openDevTools = () => {
        // Workaround for a bug with our Dev Tools on Mac
        // For some reason if you open two Dev Tools windows and close the first one, it won't register the closing
        // So what we do here is check to see if it's opened correctly and if not we reset it
        if (process.platform === 'darwin') {
            const timeout = setTimeout(() => {
                if (this.webContentsView.webContents.isDevToolsOpened()) {
                    this.webContentsView.webContents.closeDevTools();
                    this.webContentsView.webContents.openDevTools({mode: 'detach'});
                }
            }, 500);
            this.webContentsView.webContents.on('devtools-opened', () => {
                clearTimeout(timeout);
            });
        }

        this.webContentsView.webContents.openDevTools({mode: 'detach'});
    };

    /**
     * WebContents hooks
     */

    sendToRenderer = (channel: string, ...args: any[]) => {
        this.webContents?.send(channel, ...args);
    };

    private sendToParentWindow = (channel: string, ...args: any[]) => {
        if (this.parentWindow && !this.parentWindow.isDestroyed()) {
            this.parentWindow.webContents.send(channel, ...args);
        }
    };

    isDestroyed = () => {
        return this.webContentsView?.webContents?.isDestroyed() ?? true;
    };

    focus = () => {
        if (this.parentWindow.isFocused()) {
            this.webContents?.focus();
        }
    };

    /**
     * ALT key handling for the 3-dot menu (Windows/Linux)
     */

    /**
     * Loading/retry logic
     */

    private retry = (loadURL: string) => {
        return () => {
            // window was closed while retrying
            if (this.isDestroyed()) {
                return;
            }
            const loading = this.webContentsView.webContents.loadURL(loadURL, {userAgent: composeUserAgent(DeveloperMode.get('browserOnly'))});
            loading.then(this.loadSuccess(loadURL)).catch((err) => {
                if (this.maxRetries-- > 0) {
                    this.loadRetry(loadURL, err);
                } else {
                    this.sendToParentWindow(LOAD_FAILED, this.id, err.toString(), loadURL.toString());
                    this.emit(LOAD_FAILED, this.id, err.toString(), loadURL.toString());
                    this.log.info('Could not establish a connection, will continue to retry in the background', {err});
                    this.status = Status.ERROR;
                    this.retryLoad = setTimeout(this.retryInBackground(loadURL), RELOAD_INTERVAL);
                }
            });
        };
    };

    private retryInBackground = (loadURL: string) => {
        return () => {
            // window was closed while retrying
            if (this.isDestroyed()) {
                return;
            }
            const parsedURL = parseURL(loadURL);
            if (!parsedURL) {
                return;
            }
            const server = ServerManager.getServer(this.view.serverId);
            if (!server) {
                return;
            }
            getServerAPI(
                parsedURL,
                false,
                async () => {
                    await updateServerInfos([server]);
                    this.reload(loadURL);
                },
                () => {},
                (error: Error) => {
                    this.log.debug(`Cannot reach server: ${error}`);
                    this.retryLoad = setTimeout(this.retryInBackground(loadURL), RELOAD_INTERVAL);
                });
        };
    };

    private loadRetry = (loadURL: string, err: Error) => {
        if (this.isDestroyed()) {
            return;
        }
        this.retryLoad = setTimeout(this.retry(loadURL), RELOAD_INTERVAL);
        this.sendToParentWindow(LOAD_RETRY, this.id, Date.now() + RELOAD_INTERVAL, err.toString(), loadURL.toString());
        this.log.info(`failed loading URL: ${err}, retrying in ${RELOAD_INTERVAL / SECOND} seconds`);
    };

    private loadSuccess = (loadURL: string) => {
        return () => {
            if (this.isDestroyed()) {
                return;
            }
            const serverInfo = ServerManager.getRemoteInfo(this.view.serverId);
            if (!serverInfo?.serverVersion || semver.gte(serverInfo.serverVersion, '9.4.0')) {
                this.log.verbose('finished loading URL');
                this.sendToParentWindow(LOAD_SUCCESS, this.id);
                this.maxRetries = MAX_SERVER_RETRIES;
                this.status = Status.WAITING_MM;
                this.removeLoading = setTimeout(this.setInitialized, MAX_LOADING_SCREEN_SECONDS, true);
                this.emit(LOAD_SUCCESS, this.id, loadURL);
                if (this.parentWindow && this.currentURL) {
                    this.setBounds(getWindowBoundaries(this.parentWindow));
                }
            } else {
                this.sendToParentWindow(LOAD_INCOMPATIBLE_SERVER, this.id, loadURL.toString());
                this.emit(LOAD_FAILED, this.id, 'Incompatible server version', loadURL.toString());
                this.status = Status.ERROR;
            }
        };
    };

    /**
     * WebContents event handlers
     */

    private emitShortcutMenuUpdate = () => ipcMain.emit(UPDATE_SHORTCUT_MENU);

    private handleUpdateTarget = (e: Event, url: string) => {
        this.log.silly('handleUpdateTarget');
        const parsedURL = parseURL(url);
        if (parsedURL && isInternalURL(parsedURL, ServerManager.getServer(this.view.serverId)?.url ?? this.view.getLoadingURL())) {
            this.emit(UPDATE_TARGET_URL);
        } else {
            this.emit(UPDATE_TARGET_URL, url);
        }
    };

    private handleServerWasModified = (serverId: string) => {
        if (serverId === this.view.serverId) {
            this.reload();
        }
    };

    /**
     * Fires for the web app's own pushState/replaceState and for popstate caused by
     * goToOffset. This is the only point where Chromium's history stack is settled,
     * so the root reset and the back/forward button state are both derived here.
     */
    private handleDidNavigateInPage = (_event: Event, _url: string, isMainFrame: boolean) => {
        this.handlePageTitleUpdated(this.webContentsView.webContents.getTitle());
        if (isMainFrame) {
            this.collapseDuplicateHistoryEntry();
            this.sendHistoryStatus();
        }
    };

    private handlePageTitleUpdated = (newTitle: string) => {
        this.log.silly('handlePageTitleUpdated');

        if (!ServerManager.getServer(this.view.serverId)?.isLoggedIn) {
            return;
        }

        // Extract just the channel name (everything before the first " - ")
        // Remove any mention count in parentheses at the start
        const parts = newTitle.split(' - ');
        if (parts.length <= 1) {
            ViewManager.updateViewTitle(this.id, newTitle);
            return;
        }

        let channelName = parts.slice(0, -1).join(' - ');

        // Remove mention count if present
        if (channelName.startsWith('(')) {
            const endParenIndex = channelName.indexOf(')');
            if (endParenIndex !== -1) {
                channelName = channelName.substring(endParenIndex + 1).trim();
            }
        }

        // Team name and server name
        const secondPart = parts[parts.length - 1];
        const serverInfo = ServerManager.getRemoteInfo(this.serverId);
        if (serverInfo?.siteName) {
            ViewManager.updateViewTitle(this.id, channelName, secondPart.replace(serverInfo.siteName, '').trim());
        } else {
            ViewManager.updateViewTitle(this.id, channelName, secondPart);
        }
    };

    private handleAltBlur = () => {
        this.altPressStatus = false;
    };

    private generateContextMenu = (): Options => {
        const server = ServerManager.getServer(this.view.serverId);
        if (!server) {
            return {};
        }

        return {
            append: (_, parameters) => {
                const parsedURL = parseURL(parameters.linkURL);
                if (parsedURL && isInternalURL(parsedURL, server.url)) {
                    return [
                        {
                            type: 'separator' as const,
                        },
                        {
                            label: localizeMessage({id: 'app.menus.contextMenu.openInNewTab', defaultMessage: 'Open in new tab'}),
                            enabled: !ViewManager.isViewLimitReached(),
                            click() {
                                NavigationManager.openLinkInNewTab(parsedURL.toString());
                            },
                        },
                        {
                            label: localizeMessage({id: 'app.menus.contextMenu.openInNewWindow', defaultMessage: 'Open in new window'}),
                            enabled: !ViewManager.isViewLimitReached(),
                            click() {
                                NavigationManager.openLinkInNewWindow(parsedURL.toString());
                            },
                        },
                    ];
                }
                return [];
            },
        };
    };
}
