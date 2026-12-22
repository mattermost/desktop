// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import os from 'os';
import path from 'path';

import {app, ipcMain} from 'electron';

import {EMIT_CONFIGURATION} from 'common/communication';
import Config from 'common/config';
import {getDefaultDownloadLocation} from 'common/config/defaultPreferences';
import {setLoggingLevel} from 'common/log';
import ViewManager from 'common/views/viewManager';
import {handleConfigUpdate, handleGetLocalConfiguration, updateConfiguration} from 'main/app/config';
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
    localizeMessage: jest.fn(({defaultMessage}, values = {}) => Object.entries(values).reduce((message, [key, value]) => message.replace(`{${key}}`, String(value)), defaultMessage)),
}));
jest.mock('app/system/badge', () => ({
    setUnreadBadgeSetting: jest.fn(),
}));
jest.mock('app/system/tray/tray', () => ({
    refreshTrayImages: jest.fn(),
}));
jest.mock('common/views/viewManager', () => ({
    reloadConfiguration: jest.fn(),
    getViewCount: jest.fn(() => 0),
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

    describe('updateConfiguration', () => {
        const originalLocalConfigData = Config.localConfigData;
        let setMultiple;

        beforeEach(() => {
            Config.localConfigData = {servers: [{name: 'a'}, {name: 'b'}], viewLimit: 15};
            ViewManager.getViewCount.mockReturnValue(3);
            setMultiple = jest.spyOn(Config, 'setMultiple').mockImplementation(() => {});
        });

        afterEach(() => {
            Config.localConfigData = originalLocalConfigData;
            setMultiple.mockRestore();
        });

        it('should save valid settings and return no errors', () => {
            const errors = updateConfiguration({}, [{key: 'viewLimit', data: 12}, {key: 'autostart', data: true}]);

            expect(errors).toEqual([]);
            expect(setMultiple).toHaveBeenCalledWith({viewLimit: 12, autostart: true});
        });

        it('should save a view limit of 0 as no limit', () => {
            expect(updateConfiguration({}, [{key: 'viewLimit', data: 0}])).toEqual([]);
            expect(setMultiple).toHaveBeenCalledWith({viewLimit: 0});
        });

        it('should reject a view limit below the number of open views', () => {
            const errors = updateConfiguration({}, [{key: 'viewLimit', data: 2}]);

            expect(errors).toEqual([{key: 'viewLimit', message: expect.stringContaining('3')}]);
            expect(setMultiple).not.toHaveBeenCalled();
        });

        it('should accept a view limit equal to the number of open views', () => {
            expect(updateConfiguration({}, [{key: 'viewLimit', data: 3}])).toEqual([]);
            expect(setMultiple).toHaveBeenCalledWith({viewLimit: 3});
        });

        it.each([0.5, -1, undefined, '12'])('should reject a view limit of %p', (viewLimit) => {
            expect(updateConfiguration({}, [{key: 'viewLimit', data: viewLimit}])).toEqual([{key: 'viewLimit', message: expect.any(String)}]);
            expect(setMultiple).not.toHaveBeenCalled();
        });

        it('should validate only the last queued value for a setting', () => {
            expect(updateConfiguration({}, [{key: 'viewLimit', data: 0}, {key: 'viewLimit', data: 1}])).toHaveLength(1);
            expect(setMultiple).not.toHaveBeenCalled();

            expect(updateConfiguration({}, [{key: 'viewLimit', data: 1}, {key: 'viewLimit', data: 12}])).toEqual([]);
            expect(setMultiple).toHaveBeenCalledWith({viewLimit: 12});
        });

        it('should still save other settings when one is rejected', () => {
            const errors = updateConfiguration({}, [{key: 'viewLimit', data: 1}, {key: 'autostart', data: true}]);

            expect(errors).toHaveLength(1);
            expect(setMultiple).toHaveBeenCalledWith({autostart: true});
        });
    });
});
