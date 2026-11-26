// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {type MenuItemConstructorOptions} from 'electron';

import {localizeMessage} from 'main/i18nManager';

export default function createEditMenu(): MenuItemConstructorOptions {
    return {
        id: 'edit',
        label: localizeMessage({id: 'main.menus.app.edit', defaultMessage: '&Edit'}),
        submenu: [{
            role: 'undo',
            label: localizeMessage({id: 'main.menus.app.edit.undo', defaultMessage: 'Undo'}),
            accelerator: 'CmdOrCtrl+Z',
        }, {
            role: 'redo',
            label: localizeMessage({id: 'main.menus.app.edit.redo', defaultMessage: 'Redo'}),
            accelerator: 'CmdOrCtrl+SHIFT+Z',
        }, {type: 'separator'}, {
            role: 'cut',
            label: localizeMessage({id: 'main.menus.app.edit.cut', defaultMessage: 'Cut'}),
            accelerator: 'CmdOrCtrl+X',
        }, {
            role: 'copy',
            label: localizeMessage({id: 'main.menus.app.edit.copy', defaultMessage: 'Copy'}),
            accelerator: 'CmdOrCtrl+C',
        }, {
            role: 'paste',
            label: localizeMessage({id: 'main.menus.app.edit.paste', defaultMessage: 'Paste'}),
            accelerator: 'CmdOrCtrl+V',
        }, {
            role: 'pasteAndMatchStyle',
            label: localizeMessage({id: 'main.menus.app.edit.pasteAndMatchStyle', defaultMessage: 'Paste and Match Style'}),
            accelerator: 'CmdOrCtrl+SHIFT+V',
        }, {
            role: 'selectAll',
            label: localizeMessage({id: 'main.menus.app.edit.selectAll', defaultMessage: 'Select All'}),
            accelerator: 'CmdOrCtrl+A',
        }],
    };
}
