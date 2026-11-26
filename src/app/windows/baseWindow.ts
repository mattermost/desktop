// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import path from 'path';

import type {BrowserWindowConstructorOptions, Input, WebContents} from 'electron';
import {app, BrowserWindow, dialog, ipcMain} from 'electron';

import {LoadingScreen} from 'app/views/loadingScreen';
import {URLView} from 'app/views/urlView';
import {
    EMIT_CONFIGURATION,
    FOCUS_THREE_DOT_MENU,
    RELOAD_CONFIGURATION,
    TOGGLE_SECURE_INPUT,
} from 'common/communication';
import Config from 'common/config';
import {Logger} from 'common/log';
import {DEFAULT_WINDOW_HEIGHT, DEFAULT_WINDOW_WIDTH, MINIMUM_WINDOW_HEIGHT, MINIMUM_WINDOW_WIDTH, SECOND, TAB_BAR_HEIGHT} from 'common/utils/constants';
import {localizeMessage} from 'main/i18nManager';

import ContextMenu from '../../main/contextMenu';
import {getLocalPreload} from '../../main/utils';

const log = new Logger('BaseWindow');

export default class BaseWindow {
    private win: BrowserWindow;
    private loadingScreen: LoadingScreen;
    private urlView: URLView;
    private ready: boolean;
    private contextMenu: ContextMenu;

    private altPressStatus: boolean;

    constructor(options: BrowserWindowConstructorOptions) {
        this.ready = false;
        this.altPressStatus = false;

        const useNativeTitleBar = process.platform === 'linux' && Config.useNativeTitleBar;
        const windowOptions: BrowserWindowConstructorOptions = Object.assign({}, {
            fullscreenable: process.platform !== 'linux',
            show: false, // don't start the window until it is ready and only if it isn't hidden
            paintWhenInitiallyHidden: true, // we want it to start painting to get info from the webapp
            minWidth: MINIMUM_WINDOW_WIDTH,
            minHeight: MINIMUM_WINDOW_HEIGHT,
            height: DEFAULT_WINDOW_HEIGHT,
            width: DEFAULT_WINDOW_WIDTH,
            frame: useNativeTitleBar,
            titleBarStyle: useNativeTitleBar ? 'default' as const : 'hidden' as const,
            titleBarOverlay: useNativeTitleBar ? undefined : this.getTitleBarOverlay(),
            trafficLightPosition: {x: 12, y: 12},
            backgroundColor: '#000', // prevents blurry text: https://electronjs.org/docs/faq#the-font-looks-blurry-what-is-this-and-what-can-i-do
            webPreferences: {
                disableBlinkFeatures: 'Auxclick',
                preload: getLocalPreload('internalAPI.js'),
                spellcheck: typeof Config.useSpellChecker === 'undefined' ? true : Config.useSpellChecker,
            },
        }, options);
        log.debug('main window options', {windowOptions});

        if (process.platform === 'linux') {
            windowOptions.icon = path.join(path.resolve(app.getAppPath(), 'assets'), 'linux', 'app_icon.png');
        }

        this.win = new BrowserWindow(windowOptions);
        if (!this.win) {
            throw new Error('unable to create main window');
        }

        this.win.setMenuBarVisibility(false);

        this.win.webContents.once('did-finish-load', () => {
            if (!this.win || this.win.isDestroyed() || this.win.webContents.isDestroyed()) {
                return;
            }
            this.win.webContents.zoomLevel = 0;
            this.ready = true;
        });

        this.win.once('restore', () => {
            this.win?.restore();
        });
        this.win.on('closed', this.onClosed);
        this.win.on('blur', this.onBlur);
        this.win.on('unresponsive', this.onUnresponsive);
        this.win.on('enter-full-screen', this.onEnterFullScreen);
        this.win.on('leave-full-screen', this.onLeaveFullScreen);

        // Should not allow the main window to generate a window of its own
        this.win.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
        if (process.env.MM_DEBUG_SETTINGS) {
            this.win.webContents.openDevTools({mode: 'detach'});
        }

        this.contextMenu = new ContextMenu({}, this.win);
        this.contextMenu.reload();

        this.loadingScreen = new LoadingScreen(this.win);
        this.urlView = new URLView(this.win);

        ipcMain.on(EMIT_CONFIGURATION, this.onEmitConfiguration);
    }

    get isReady() {
        return this.ready;
    }

    get browserWindow() {
        return this.win;
    }

    handleAltKeyPressed = (_: Event, input: Input) => {
        log.silly('handleInputEvents', {input});

        if (input.type === 'keyDown') {
            this.altPressStatus = input.key === 'Alt' &&
                input.alt === true &&
                input.control === false &&
                input.shift === false &&
                input.meta === false;
        }

        if (input.key !== 'Alt') {
            this.altPressStatus = false;
        }

        if (input.type === 'keyUp' && this.altPressStatus === true) {
            this.focusThreeDotMenu();
        }
    };

    focusThreeDotMenu = () => {
        if (this.win) {
            this.win.webContents.focus();
            this.win.webContents.send(FOCUS_THREE_DOT_MENU);
        }
    };

    sendToRenderer = (channel: string, ...args: unknown[]) => {
        this.sendToRendererWithRetry(3, channel, ...args);
    };

    showLoadingScreen = (condition?: () => boolean) => {
        this.loadingScreen.show(condition);
    };

    fadeLoadingScreen = () => {
        this.loadingScreen.fade();
    };

    registerThemeManager = (register: (webContents: WebContents) => void) => {
        register(this.win.webContents);
        this.loadingScreen.registerThemeManager(register);
        this.urlView.registerThemeManager(register);
    };

    showURLView = (url: string) => {
        this.urlView.show(url);
    };

    private sendToRendererWithRetry = (maxRetries: number, channel: string, ...args: unknown[]) => {
        if (!this.win || this.win.isDestroyed()) {
            return;
        }
        if (!this.ready) {
            if (maxRetries > 0) {
                log.debug(`Can't send ${channel}, will retry`);
                setTimeout(() => {
                    this.sendToRendererWithRetry(maxRetries - 1, channel, ...args);
                }, SECOND);
            } else {
                log.error(`Unable to send the message to the main window for message type ${channel}`);
            }
            return;
        }
        this.win.webContents.send(channel, ...args);
    };

    private getTitleBarOverlay = () => {
        return {
            color: Config.darkMode ? 'rgba(25, 27, 31, 0)' : 'rgba(255, 255, 255, 0)',
            symbolColor: Config.darkMode ? 'rgba(227, 228, 232, 0.64)' : 'rgba(63, 67, 80, 0.64)',
            height: TAB_BAR_HEIGHT,
        };
    };

    private onBlur = () => {
        ipcMain.emit(TOGGLE_SECURE_INPUT, null, false);
    };

    private onClosed = () => {
        log.info('window closed');
        this.ready = false;
        ipcMain.off(EMIT_CONFIGURATION, this.onEmitConfiguration);
        this.contextMenu.dispose();
        this.loadingScreen.destroy();
        this.urlView.destroy();
    };

    private onUnresponsive = () => {
        if (!this.win) {
            throw new Error('BrowserWindow \'unresponsive\' event has been emitted');
        }
        dialog.showMessageBox(this.win, {
            type: 'warning',
            title: app.name,
            message: localizeMessage({id: 'main.CriticalErrorHandler.unresponsive.dialog.message', defaultMessage: 'The window is no longer responsive.\nDo you want to wait until the window becomes responsive again?'}),
            buttons: [
                localizeMessage({id: 'label.no', defaultMessage: 'No'}),
                localizeMessage({id: 'label.yes', defaultMessage: 'Yes'}),
            ],
            defaultId: 0,
        }).then(({response}) => {
            if (response === 0) {
                log.error('BrowserWindow \'unresponsive\' event has been emitted');
                app.relaunch();
            }
        });
    };

    private onEnterFullScreen = () => {
        this.win?.webContents.send('enter-full-screen');
    };

    private onLeaveFullScreen = () => {
        this.win?.webContents.send('leave-full-screen');
    };

    private onEmitConfiguration = () => {
        this.win.webContents.send(RELOAD_CONFIGURATION);
        if (process.platform !== 'darwin') {
            const useNativeTitleBar = process.platform === 'linux' && Config.useNativeTitleBar;
            if (!useNativeTitleBar) {
                this.win.setTitleBarOverlay(this.getTitleBarOverlay());
            }
        }
    };
}
