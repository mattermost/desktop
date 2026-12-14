// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {MenuItemConstructorOptions, BaseWindow, MenuItem} from 'electron';
import {app, BrowserWindow} from 'electron';

import MainWindow from 'app/mainWindow/mainWindow';
import ServerHub from 'app/serverHub';
import TabManager from 'app/tabs/tabManager';
import PopoutManager from 'app/windows/popoutManager';
import Config from 'common/config';
import ServerManager from 'common/servers/serverManager';
import {ViewType} from 'common/views/MattermostView';
import ViewManager from 'common/views/viewManager';
import {handleShowSettingsModal} from 'main/app/intercom';
import {localizeMessage} from 'main/i18nManager';

export function createAppMenu(): MenuItemConstructorOptions {
    const appName = app.name;
    return {
        id: 'app',
        label: '&' + appName,
        submenu: [
            {
                label: localizeMessage({id: 'main.menus.app.file.about', defaultMessage: 'About {appName}'}, {appName}),
                role: 'about',
            },
            {type: 'separator'},
            ...getSettingsAndSignInToAnotherServerMenu(),
            {type: 'separator'},
            {
                role: 'hide',
                label: localizeMessage({id: 'main.menus.app.file.hide', defaultMessage: 'Hide {appName}'}, {appName}),
            }, {
                role: 'hideOthers',
                label: localizeMessage({id: 'main.menus.app.file.hideOthers', defaultMessage: 'Hide Others'}),
            }, {
                role: 'unhide',
                label: localizeMessage({id: 'main.menus.app.file.unhide', defaultMessage: 'Show All'}),
            }, {type: 'separator'}, {
                role: 'quit',
                label: localizeMessage({id: 'main.menus.app.file.quit', defaultMessage: 'Quit {appName}'}, {appName}),
            },
        ],
    };
}

export function createFileMenu() {
    const fileMenu: MenuItemConstructorOptions[] = getBaseFileMenu();

    if (process.platform !== 'darwin') {
        fileMenu.push(
            {type: 'separator'},
            ...getSettingsAndSignInToAnotherServerMenu(),
            {type: 'separator'}, {
                role: 'quit',
                label: localizeMessage({id: 'main.menus.app.file.exit', defaultMessage: 'Exit'}),
                accelerator: 'CmdOrCtrl+Q',
            });
    }

    return {
        id: 'file',
        label: localizeMessage({id: 'main.menus.app.file', defaultMessage: '&File'}),
        submenu: fileMenu,
    };
}

// Electron's getFocusedWindow() returns the owner BrowserWindow when that
// window's DevTools is focused, so also exclude the DevTools-focused case.
function isMainWindowContentFocused() {
    const mainWindow = MainWindow.get();
    const focusedWindow = BrowserWindow.getFocusedWindow();
    return focusedWindow === mainWindow && !focusedWindow?.webContents?.isDevToolsFocused();
}

function getBaseFileMenu(): MenuItemConstructorOptions[] {
    const baseFileMenu: MenuItemConstructorOptions[] = [];
    const currentServerId = ServerManager.getCurrentServerId();
    if (currentServerId) {
        baseFileMenu.push({
            label: localizeMessage({id: 'main.menus.app.window.newWindow', defaultMessage: 'New Window'}),
            accelerator: 'CmdOrCtrl+N',
            enabled: !ViewManager.isViewLimitReached(),
            click() {
                PopoutManager.createNewWindow(currentServerId);
            },
        },
        {
            label: localizeMessage({id: 'main.menus.app.window.newTab', defaultMessage: 'New Tab'}),
            accelerator: 'CmdOrCtrl+T',
            enabled: !ViewManager.isViewLimitReached(),
            click() {
                const server = ServerManager.getServer(currentServerId);
                if (!server) {
                    return;
                }
                const view = ViewManager.createView(server, ViewType.TAB);
                if (!view) {
                    return;
                }
                TabManager.switchToTab(view.id);
            },
        }, {type: 'separator'});
    }

    const mainWindowContentFocused = isMainWindowContentFocused();
    baseFileMenu.push({
        role: 'close',
        label: localizeMessage({id: 'main.menus.app.window.closeWindow', defaultMessage: 'Close Window'}),
        accelerator: mainWindowContentFocused ? 'CmdOrCtrl+Shift+W' : 'CmdOrCtrl+W',
    });

    const tabs = currentServerId ? TabManager.getOrderedTabsForServer(currentServerId) : [];
    if (mainWindowContentFocused) {
        if (tabs.length > 1) {
            baseFileMenu.push({
                label: localizeMessage({id: 'main.menus.app.window.closeTab', defaultMessage: 'Close Tab'}),
                accelerator: 'CmdOrCtrl+W',
                click(_: MenuItem, window?: BaseWindow) {
                    if (MainWindow.get() === window) {
                        const view = TabManager.getCurrentActiveTabView();
                        if (view) {
                            ViewManager.removeView(view.id);
                        }
                    } else {
                        window?.close();
                    }
                },
            });
        } else {
            baseFileMenu.push({
                label: localizeMessage({id: 'main.menus.app.window.closeWindow', defaultMessage: 'Close Window'}),
                visible: false,
                accelerator: 'CmdOrCtrl+W',
                click() {
                    MainWindow.get()?.close();
                },
            });
        }
    }

    return baseFileMenu;
}

function getSettingsAndSignInToAnotherServerMenu(): MenuItemConstructorOptions[] {
    const settingsLabel = process.platform === 'darwin' ? localizeMessage({id: 'main.menus.app.file.preferences', defaultMessage: 'Preferences...'}) : localizeMessage({id: 'main.menus.app.file.settings', defaultMessage: 'Settings...'});
    const platformAppMenu: MenuItemConstructorOptions[] = [{
        label: settingsLabel,
        accelerator: 'CmdOrCtrl+,',
        click() {
            handleShowSettingsModal();
        },
    }];

    if (Config.enableServerManagement === true && ServerManager.hasServers()) {
        platformAppMenu.push({
            label: localizeMessage({id: 'main.menus.app.file.signInToAnotherServer', defaultMessage: 'Sign in to Another Server'}),
            click() {
                ServerHub.showNewServerModal();
            },
        });
    }

    return platformAppMenu;
}
