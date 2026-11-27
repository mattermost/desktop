// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {BrowserWindow, Input, MenuItem, MenuItemConstructorOptions} from 'electron';
import {clipboard, Menu} from 'electron';

import WebContentsManager from 'app/views/webContentsManager';
import PopoutManager from 'app/windows/popoutManager';
import {Logger} from 'common/log';
import {ViewType} from 'common/views/MattermostView';
import ViewManager from 'common/views/viewManager';
import {localizeMessage} from 'main/i18nManager';

import TabManager from './tabs/tabManager';

const log = new Logger('PopoutMenu');

function createTemplate(viewId: string) {
    const view = ViewManager.getView(viewId);
    if (!view) {
        return [];
    }
    const isWindow = view.type === ViewType.WINDOW;
    const isLastTab = view.type === ViewType.TAB && TabManager.getOrderedTabsForServer(view.serverId).length === 1;

    const template: Array<MenuItemConstructorOptions | MenuItem> = [
        {
            label: localizeMessage({id: 'main.menus.popoutMenu.copyLink', defaultMessage: 'Copy Link'}),
            click() {
                const webContentsView = WebContentsManager.getView(viewId);
                if (!webContentsView) {
                    return;
                }
                const url = webContentsView.getWebContentsView().webContents.getURL();
                clipboard.writeText(url).catch((err) => {
                    log.error('Failed to copy the link', {err});
                });
            },
        },
    ];

    if (!isLastTab) {
        template.push(...[{
            type: 'separator' as const,
        },
        {
            label: isWindow ? localizeMessage({id: 'main.menus.popoutMenu.moveToMainWindow', defaultMessage: 'Move to Main Window'}) : localizeMessage({id: 'main.menus.popoutMenu.moveToNewWindow', defaultMessage: 'Move to New Window'}),
            click() {
                if (isWindow) {
                    ViewManager.updateViewType(viewId, ViewType.TAB);
                } else {
                    ViewManager.updateViewType(viewId, ViewType.WINDOW);
                }
            },
        },
        {
            label: isWindow ? localizeMessage({id: 'main.menus.popoutMenu.closeWindow', defaultMessage: 'Close Window'}) : localizeMessage({id: 'main.menus.popoutMenu.closeTab', defaultMessage: 'Close Tab'}),
            click() {
                ViewManager.removeView(viewId);
            },
        }]);
    }

    if (isWindow) {
        template.push({
            type: 'separator',
        }, {
            label: localizeMessage({id: 'main.menus.popoutMenu.developerTools', defaultMessage: 'Developer Tools'}),
            submenu: [
                {
                    label: localizeMessage({id: 'main.menus.popoutMenu.developerToolsApplicationWrapper', defaultMessage: 'Developer Tools for Application Wrapper'}),
                    click() {
                        PopoutManager.getWindow(viewId)?.browserWindow.webContents.openDevTools({mode: 'detach'});
                    },
                },
                {
                    label: localizeMessage({id: 'main.menus.popoutMenu.developerToolsCurrentView', defaultMessage: 'Developer Tools for Current View'}),
                    click() {
                        WebContentsManager.getView(viewId)?.getWebContentsView().webContents.openDevTools({mode: 'detach'});
                    },
                },
            ],
        });
    }
    return template;
}

function createMenu(viewId: string) {
    // Electron is enforcing certain variables that it doesn't need
    return Menu.buildFromTemplate(createTemplate(viewId));
}

export function createSetNativeTitleBar(window: BrowserWindow, viewId: string) {
    return (event: Event, input: Input) => {
        if (input.key === 'Alt') {
            window.setMenu(Menu.buildFromTemplate([{
                label: localizeMessage({id: 'main.menus.popoutMenu.title', defaultMessage: 'Popout Menu'}),
                submenu: createTemplate(viewId) as MenuItemConstructorOptions[],
            }]));
        }
    };
}

export default function PopoutMenu(viewId: string) {
    const menu = createMenu(viewId);
    menu.once('menu-will-close', () => {
        WebContentsManager.getView(viewId)?.focus();
    });
    menu.popup();
}
