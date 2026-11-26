// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
'use strict';

import type {MenuItemConstructorOptions} from 'electron';
import {Menu} from 'electron';

import MainWindow from 'app/mainWindow/mainWindow';
import MessageModal from 'app/mainWindow/modals/messageModal';
import ModalManager from 'app/mainWindow/modals/modalManager';
import {ModalConstants} from 'common/constants';
import ServerManager from 'common/servers/serverManager';
import {localizeMessage} from 'main/i18nManager';
import {getLocalPreload} from 'main/utils';

export default function createTrayMenu() {
    const servers = ServerManager.getOrderedServers();
    const template: MenuItemConstructorOptions[] = [
        ...servers.slice(0, 9).map((server) => {
            return {
                label: server.name.length > 50 ? `${server.name.slice(0, 50)}...` : server.name,
                click: () => {
                    MainWindow.show();
                    ServerManager.updateCurrentServer(server.id);
                },
            };
        }), {
            type: 'separator',
        }, {
            label: process.platform === 'darwin' ? localizeMessage({id: 'main.menus.tray.preferences', defaultMessage: 'Preferences...'}) : localizeMessage({id: 'main.menus.tray.settings', defaultMessage: 'Settings...'}),
            click: () => {
                const mainWindow = MainWindow.get();
                if (!mainWindow || MessageModal.isCloseConfirmOpen()) {
                    return;
                }

                mainWindow.show();

                ModalManager.addModal(
                    ModalConstants.SETTINGS_MODAL,
                    'mattermost-desktop://renderer/settings.html',
                    getLocalPreload('internalAPI.js'),
                    null,
                    mainWindow,
                );
            },
        }, {
            type: 'separator',
        }, {
            role: 'quit',
        },
    ];

    return Menu.buildFromTemplate(template);
}
