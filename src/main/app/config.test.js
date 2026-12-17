// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import os from 'os';
import path from 'path';

import {app, ipcMain} from 'electron';

import {EMIT_CONFIGURATION} from 'common/communication';
import Config from 'common/config';
import {getDefaultDownloadLocation} from 'common/config/defaultPreferences';
import {setLoggingLevel} from 'common/log';
import {handleConfigUpdate, handleGetLocalConfiguration} from 'main/app/config';
import {handleMainWindowIsShown} from 'main/app/intercom';
import AutoLauncher from 'main/AutoLauncher';
import i18nManager from 'main/i18nManager';

jest.mock('electron', () => ({
    app: {
        getAppPath: () => '/path/to/app',
        isReady: jest.fn(),
        setPath: jest.fn(),
        getPath: jest.fn(() => '/valid/downloads/path'),
    },
    ipcMain: {
        emit: jest.fn(),
        on: jest.fn(),
    },
}));

jest.mock('os', () => ({
    homedir: jest.fn(),
}));

jest.mock('main/app/utils', () => ({
    handleUpdateMenuEvent: jest.fn(),
    updateSpellCheckerLocales: jest.fn(),
    setLoggingLevel: jest.fn(),
}));
jest.mock('main/app/intercom', () => ({
    handleMainWindowIsShown: jest.fn(),
}));
jest.mock('main/AutoLauncher', () => ({
    enable: jest.fn(),
    disable: jest.fn(),
}));
jest.mock('main/i18nManager', () => ({
    useConfiguredLanguage: jest.fn(),
}));
jest.mock('app/system/badge', () => ({
    setUnreadBadgeSetting: jest.fn(),
}));
jest.mock('app/system/tray/tray', () => ({
    refreshTrayImages: jest.fn(),
}));
jest.mock('common/views/viewManager', () => ({
    reloadConfiguration: jest.fn(),
}));
jest.mock('app/views/loadingScreen', () => ({}));
jest.mock('app/mainWindow/mainWindow', () => ({
    sendToRenderer: jest.fn(),
}));

describe('main/app/config', () => {
    describe('handleConfigUpdate', () => {
        const originalPlatform = process.platform;
        const originalXDGDownloadDir = process.env.XDG_DOWNLOAD_DIR;
        beforeEach(() => {
            AutoLauncher.enable.mockResolvedValue({});
            AutoLauncher.disable.mockResolvedValue({});
        });

        afterEach(() => {
            delete Config.registryConfigData;
            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });

            if (originalXDGDownloadDir) {
                process.env.XDG_DOWNLOAD_DIR = originalXDGDownloadDir;
            } else {
                delete process.env.XDG_DOWNLOAD_DIR;
            }
            // eslint-disable-next-line no-underscore-dangle
            global.__IS_MAC_APP_STORE__ = false;
        });

        it('should emit configuration event', () => {
            const newConfig = {
                foo: 'bar',
            };
            handleConfigUpdate(newConfig);
            expect(ipcMain.emit).toBeCalledWith(EMIT_CONFIGURATION, true, newConfig);
        });

        it('should apply the language before the menus are rebuilt', () => {
            app.isReady.mockReturnValue(true);
            ipcMain.emit.mockImplementation(() => {
                expect(i18nManager.useConfiguredLanguage).toHaveBeenCalledWith('fr');
            });
            handleConfigUpdate({appLanguage: 'fr'});
            expect(ipcMain.emit).toHaveBeenCalledWith(EMIT_CONFIGURATION, true, {appLanguage: 'fr'});
            ipcMain.emit.mockReset();
            app.isReady.mockReset();
        });

        it('should set download path if applicable', () => {
            handleConfigUpdate({downloadLocation: '/a/download/location'});
            expect(app.setPath).toHaveBeenCalledWith('downloads', '/a/download/location');
        });

        it('should return undefined for Mac App Store builds', () => {
            // eslint-disable-next-line @typescript-eslint/ban-ts-comment
            // @ts-ignore
            // eslint-disable-next-line no-underscore-dangle
            global.__IS_MAC_APP_STORE__ = true;

            expect(getDefaultDownloadLocation()).toBeUndefined();
        });

        it('should return XDG_DOWNLOAD_DIR if running on Linux and environment variable is set', () => {
            Object.defineProperty(process, 'platform', {
                value: 'linux',
            });

            process.env.XDG_DOWNLOAD_DIR = '/home/user/xdg-downloads';
            const result = getDefaultDownloadLocation();
            expect(result).toBe('/home/user/xdg-downloads');
        });

        it('should return app.getPath("downloads") if available', () => {
            // eslint-disable-next-line @typescript-eslint/ban-ts-comment
            // @ts-ignore
            // eslint-disable-next-line no-underscore-dangle
            global.__IS_MAC_APP_STORE__ = false;

            (app.getPath).mockReturnValue('/custom/downloads');

            const result = getDefaultDownloadLocation();

            expect(result).toBe('/custom/downloads');
            expect(app.getPath).toHaveBeenCalledWith('downloads');
        });

        it('should fallback to home directory if app.getPath("downloads") is not available', () => {
            (app.getPath).mockReturnValue(null);

            (os.homedir).mockReturnValue('/home/user');

            const result = getDefaultDownloadLocation();

            expect(result).toBe(path.join('/home/user', 'Downloads'));
            expect(app.getPath).toHaveBeenCalledWith('downloads');
        });

        it('should enable/disable auto launch on windows/linux', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'win32',
            });

            handleConfigUpdate({});
            expect(AutoLauncher.disable).toHaveBeenCalled();

            handleConfigUpdate({autostart: true});
            expect(AutoLauncher.enable).toHaveBeenCalled();

            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
        });

        it('should recheck servers after config update if registry data is pulled in', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'win32',
            });
            Config.registryConfigData = {};

            app.isReady.mockReturnValue(true);
            handleConfigUpdate({servers: []});
            expect(handleMainWindowIsShown).toHaveBeenCalled();

            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
        });

        it('should set logging level correctly', () => {
            handleConfigUpdate({logLevel: 'info'});
            expect(setLoggingLevel).toBeCalledWith('info');
            handleConfigUpdate({logLevel: 'debug'});
            expect(setLoggingLevel).toBeCalledWith('debug');
        });
    });

    describe('handleGetLocalConfiguration', () => {
        const originalLocalConfigData = Config.localConfigData;
        const originalCombinedData = Config.combinedData;

        afterEach(() => {
            Config.localConfigData = originalLocalConfigData;
            Config.combinedData = originalCombinedData;
        });

        it('should return the default view limit when the stored view limit is undefined', () => {
            Config.localConfigData = {servers: [], viewLimit: undefined};
            Config.combinedData = {viewLimit: undefined};

            expect(handleGetLocalConfiguration().viewLimit).toBe(15);
        });

        it('should keep a view limit of 0 as no limit', () => {
            Config.localConfigData = {servers: [], viewLimit: 0};
            Config.combinedData = {viewLimit: 0};

            expect(handleGetLocalConfiguration().viewLimit).toBe(0);
        });
    });
});
