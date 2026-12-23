// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {app, ipcMain, nativeTheme} from 'electron';

import {setUnreadBadgeSetting} from 'app/system/badge';
import Tray from 'app/system/tray/tray';
import {EMIT_CONFIGURATION} from 'common/communication';
import Config from 'common/config';
import {Logger, setLoggingLevel} from 'common/log';
import ServerManager from 'common/servers/serverManager';
import ViewManager from 'common/views/viewManager';
import AutoLauncher from 'main/AutoLauncher';
import i18nManager, {localizeMessage} from 'main/i18nManager';

import type {CombinedConfig, CurrentConfig} from 'types/config';
import type {DeveloperSettings, SaveQueueItem, SettingsSaveError} from 'types/settings';

import {handleMainWindowIsShown} from './intercom';
import {updateSpellCheckerLocales} from './utils';

const log = new Logger('App.Config');

//
// config event handlers
//

export function handleGetConfiguration() {
    log.debug('handleGetConfiguration');

    return Config.data;
}

export function handleGetLocalConfiguration() {
    log.debug('handleGetLocalConfiguration');

    return {
        ...Config.defaultData,
        ...Config.localData,
        viewLimit: Config.viewLimit,
        appName: app.name,
        enableServerManagement: Config.enableServerManagement,
        canUpgrade: Config.canUpgrade,
    };
}

const settingValidators: Partial<Record<keyof CurrentConfig, (value: unknown) => string | undefined>> = {
    viewLimit: (value) => {
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
            return localizeMessage({id: 'main.app.config.viewLimit.notWholeNumber', defaultMessage: 'Enter a whole number, or leave the field blank for no limit.', description: 'Error under the "Maximum number of open views" field in Settings when the value is not a whole number of zero or more.'});
        }
        const viewCount = ViewManager.getViewCount();
        if (value !== 0 && value < viewCount) {
            return localizeMessage({id: 'main.app.config.viewLimit.belowViewCount', defaultMessage: 'Enter at least {viewCount}, the number of tabs and windows open now.', description: 'Error under the "Maximum number of open views" field in Settings when the value is lower than the number of tabs and windows currently open across all servers. {viewCount} is that number.'}, {viewCount});
        }
        return undefined;
    },
};

export function updateConfiguration(event: Electron.IpcMainInvokeEvent, properties: SaveQueueItem[] = []): SettingsSaveError[] {
    log.debug('updateConfiguration');

    const newData = properties.reduce((obj, data) => {
        (obj as any)[data.key] = data.data;
        return obj;
    }, {} as Partial<CurrentConfig>);

    const errors: SettingsSaveError[] = [];
    for (const key of Object.keys(newData) as Array<keyof CurrentConfig>) {
        const message = settingValidators[key]?.(newData[key]);
        if (message) {
            log.warn('Rejected invalid setting', {key});
            errors.push({key, message});
            delete newData[key];
        }
    }

    if (Object.keys(newData).length) {
        Config.setMultiple(newData);
    }
    return errors;
}

export function handleUpdateTheme() {
    log.debug('Config.handleUpdateTheme');

    Config.set('darkMode', nativeTheme.shouldUseDarkColors);
}

export function handleConfigUpdate(newConfig: CombinedConfig) {
    if (newConfig.logLevel) {
        setLoggingLevel(newConfig.logLevel);
    }

    log.debug('handleConfigUpdate');

    if (!newConfig) {
        return;
    }

    setUnreadBadgeSetting(newConfig && newConfig.showUnreadBadge);
    updateSpellCheckerLocales();

    if (newConfig.downloadLocation) {
        try {
            app.setPath('downloads', newConfig.downloadLocation);
        } catch (e) {
            log.error('There was a problem trying to set the default download path', {e});
        }
    }

    if (process.platform === 'win32' || process.platform === 'linux') {
        const autoStartTask = newConfig.autostart ? AutoLauncher.enable() : AutoLauncher.disable();
        autoStartTask.then(() => {
            log.info('config.autostart has been configured:', {autostart: newConfig.autostart});
        }).catch((err) => {
            log.error('error:', {err});
        });
    }

    if (app.isReady()) {
        handleMainWindowIsShown();

        // Before EMIT_CONFIGURATION, which rebuilds the menus in it.
        i18nManager.useConfiguredLanguage(newConfig.appLanguage);
    }

    if (newConfig.trayIconTheme) {
        Tray.refreshImages(newConfig.trayIconTheme);
    }

    ipcMain.emit(EMIT_CONFIGURATION, true, newConfig);
}

export function handleDarkModeChange(darkMode: boolean) {
    log.debug('handleDarkModeChange', {darkMode});

    Tray.refreshImages(Config.trayIconTheme);
    ipcMain.emit(EMIT_CONFIGURATION, true, Config.data);
}

export function handleDeveloperModeUpdated(json: DeveloperSettings) {
    log.debug('handleDeveloperModeUpdated', {json});

    if (['browserOnly', 'disableContextMenu'].some((key) => Object.hasOwn(json, key))) {
        ServerManager.init();
    }
}
