// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {type MenuItemConstructorOptions} from 'electron';

import CallsWidgetWindow from 'app/callsWidgetWindow';
import MainWindow from 'app/mainWindow/mainWindow';
import TabManager from 'app/tabs/tabManager';
import WebContentsManager from 'app/views/webContentsManager';
import Config from 'common/config';
import ServerManager from 'common/servers/serverManager';
import {clearAllData, clearDataForServer} from 'main/app/utils';
import DeveloperMode from 'main/developerMode';
import downloadsManager from 'main/downloadsManager';
import {localizeMessage} from 'main/i18nManager';

import {getFocusedOrActiveTabView} from './menuTargetView';

export default function createViewMenu() {
    const devToolsSubMenu: MenuItemConstructorOptions[] = [
        {
            label: localizeMessage({id: 'main.menus.app.view.devToolsMainWindow', defaultMessage: 'Developer Tools for Main Window'}),
            accelerator: (() => {
                if (process.platform === 'darwin') {
                    return 'Alt+Command+I';
                }
                return 'Ctrl+Shift+I';
            })(),
            click() {
                MainWindow.get()?.webContents.openDevTools({mode: 'detach'});
            },
        },
        {
            label: localizeMessage({id: 'main.menus.app.view.devToolsCurrentTab', defaultMessage: 'Developer Tools for Current Tab'}),
            click() {
                TabManager.getCurrentActiveTabView()?.openDevTools();
            },
            accelerator: 'f12',
        },
    ];

    if (CallsWidgetWindow.isOpen()) {
        devToolsSubMenu.push({
            label: localizeMessage({id: 'main.menus.app.view.devToolsCurrentCallWidget', defaultMessage: 'Developer Tools for Call Widget'}),
            click() {
                CallsWidgetWindow.openDevTools();
            },
        });

        if (CallsWidgetWindow.isPopoutOpen()) {
            devToolsSubMenu.push({
                label: localizeMessage({id: 'main.menus.app.view.devToolsCurrentCallWidgetPopout', defaultMessage: 'Developer Tools for Call Widget Popout'}),
                click() {
                    CallsWidgetWindow.openPopoutDevTools();
                },
            });
        }
    }

    if (DeveloperMode.enabled()) {
        devToolsSubMenu.push(
            {type: 'separator'},
            {
                label: localizeMessage({id: 'main.menus.app.view.developerModeBrowserOnly', defaultMessage: 'Browser Only Mode'}),
                type: 'checkbox' as const,
                checked: DeveloperMode.get('browserOnly'),
                click() {
                    DeveloperMode.toggle('browserOnly');
                },
            },
            {
                label: localizeMessage({id: 'main.menus.app.view.developerModeDisableNotificationStorage', defaultMessage: 'Disable Notification Storage'}),
                type: 'checkbox' as const,
                checked: DeveloperMode.get('disableNotificationStorage'),
                click() {
                    DeveloperMode.toggle('disableNotificationStorage');
                },
            },
            {
                label: localizeMessage({id: 'main.menus.app.view.developerModeDisableUserActivityMonitor', defaultMessage: 'Disable User Activity Monitor'}),
                type: 'checkbox' as const,
                checked: DeveloperMode.get('disableUserActivityMonitor'),
                click() {
                    DeveloperMode.toggle('disableUserActivityMonitor');
                },
            },
            {
                label: localizeMessage({id: 'main.menus.app.view.developerModeDisableContextMenu', defaultMessage: 'Disable Context Menu'}),
                type: 'checkbox' as const,
                checked: DeveloperMode.get('disableContextMenu'),
                click() {
                    DeveloperMode.toggle('disableContextMenu');
                },
            },
            {
                label: localizeMessage({id: 'main.menus.app.view.developerModeDisableDevTools', defaultMessage: 'Disable React/Redux Dev Tools'}),
                type: 'checkbox' as const,
                checked: DeveloperMode.get('disableDevTools'),
                click() {
                    DeveloperMode.toggle('disableDevTools');
                },
            },
        );
    }

    const viewSubMenu: Electron.MenuItemConstructorOptions[] = [{
        label: localizeMessage({id: 'main.menus.app.view.find', defaultMessage: 'Find..'}),
        accelerator: 'CmdOrCtrl+F',
        click() {
            WebContentsManager.getFocusedView()?.openFind();
        },
    }, {
        label: localizeMessage({id: 'main.menus.app.view.reload', defaultMessage: 'Reload'}),
        accelerator: 'CmdOrCtrl+R',
        click() {
            const view = getFocusedOrActiveTabView();
            if (view) {
                view.reload(view.currentURL);
            }
        },
    }, {
        label: localizeMessage({id: 'main.menus.app.view.clearCacheAndReload', defaultMessage: 'Clear Cache and Reload'}),
        accelerator: 'Shift+CmdOrCtrl+R',
        click() {
            const view = getFocusedOrActiveTabView();
            if (view) {
                WebContentsManager.clearCacheAndReloadView(view.id);
            }
        },
    }];

    if (process.platform !== 'linux') {
        viewSubMenu.push({
            role: 'togglefullscreen',
            label: localizeMessage({id: 'main.menus.app.view.fullscreen', defaultMessage: 'Toggle Full Screen'}),
            accelerator: process.platform === 'darwin' ? 'Ctrl+Cmd+F' : 'F11',
        });
    }

    viewSubMenu.push({type: 'separator'}, {
        label: localizeMessage({id: 'main.menus.app.view.actualSize', defaultMessage: 'Actual Size'}),
        role: 'resetZoom',
        accelerator: 'CmdOrCtrl+0',
    }, {
        role: 'zoomIn',
        label: localizeMessage({id: 'main.menus.app.view.zoomIn', defaultMessage: 'Zoom In'}),
        accelerator: 'CmdOrCtrl+=',
    }, {
        role: 'zoomIn',
        visible: false,
        accelerator: 'CmdOrCtrl+Shift+=',
    }, {
        role: 'zoomIn',
        visible: false,
        accelerator: 'CmdOrCtrl+Plus',
    }, {
        role: 'zoomOut',
        label: localizeMessage({id: 'main.menus.app.view.zoomOut', defaultMessage: 'Zoom Out'}),
        accelerator: 'CmdOrCtrl+-',
    }, {
        role: 'zoomOut',
        visible: false,
        accelerator: 'CmdOrCtrl+Shift+-',
    }, {type: 'separator'}, {
        id: 'app-menu-downloads',
        label: localizeMessage({id: 'main.menus.app.view.downloads', defaultMessage: 'Downloads'}),
        enabled: downloadsManager.hasDownloads(),
        click() {
            return downloadsManager.openDownloadsDropdown();
        },
    }, {type: 'separator'});

    const currentServerId = ServerManager.getCurrentServerId();
    if (currentServerId) {
        viewSubMenu.push({
            id: 'clear-data-for-server',
            label: localizeMessage({id: 'main.menus.app.view.clearDataForServer', defaultMessage: 'Clear Data for Current Server'}),
            async click() {
                const server = ServerManager.getServer(currentServerId);
                if (!server) {
                    return;
                }
                clearDataForServer(server);
            },
        });
    }

    viewSubMenu.push({
        id: 'clear-data',
        label: localizeMessage({id: 'main.menus.app.view.clearAllData', defaultMessage: 'Clear All Data'}),
        async click() {
            return clearAllData();
        },
    }, {type: 'separator'}, {
        label: localizeMessage({id: 'main.menus.app.view.devToolsSubMenu', defaultMessage: 'Developer Tools'}),
        submenu: devToolsSubMenu,
    });

    if (process.platform === 'linux') {
        viewSubMenu.push({type: 'separator'});
        viewSubMenu.push({
            label: localizeMessage({id: 'main.menus.app.view.toggleDarkMode', defaultMessage: 'Toggle Dark Mode'}),
            click() {
                Config.set('darkMode', !Config.darkMode);
            },
        });
    }

    return {
        id: 'view',
        label: localizeMessage({id: 'main.menus.app.view', defaultMessage: '&View'}),
        submenu: viewSubMenu,
    };
}
