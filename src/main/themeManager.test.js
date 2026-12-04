// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

'use strict';

import {ipcMain, nativeTheme} from 'electron';

import {
    DARK_MODE_CHANGE,
    RESET_THEME,
    SERVER_SWITCHED,
    SERVER_THEME_CHANGED,
    UPDATE_THEME,
} from 'common/communication';
import ServerManager from 'common/servers/serverManager';
import ViewManager from 'common/views/viewManager';

import {ThemeManager} from './themeManager';

jest.mock('electron', () => {
    const EventEmitter = jest.requireActual('events');
    const mockIpcMain = new EventEmitter();
    mockIpcMain.handle = jest.fn((event, handler) => mockIpcMain.on(event, handler));
    let themeSource = 'system';

    return {
        ipcMain: mockIpcMain,
        mockIpcMain,
        nativeTheme: {
            get themeSource() {
                return themeSource;
            },
            set themeSource(source) {
                themeSource = source;
            },
        },
    };
});

jest.mock('common/config', () => ({
    themeSyncing: true,
}));

jest.mock('common/servers/serverManager', () => {
    const EventEmitter = jest.requireActual('events');
    return Object.assign(new EventEmitter(), {
        getCurrentServerId: jest.fn(),
        getServer: jest.fn(),
        getAllServers: jest.fn(),
    });
});

jest.mock('common/views/viewManager', () => {
    const EventEmitter = jest.requireActual('events');
    const mockViewManager = new EventEmitter();

    return {
        on: jest.fn((event, handler) => mockViewManager.on(event, handler)),
        emit: jest.fn((event, ...args) => mockViewManager.emit(event, ...args)),
        getViewsByServerId: jest.fn(),
        mockViewManager,
    };
});

describe('ThemeManager', () => {
    let themeManager;
    let mockWebContents;
    let mockWebContents2;

    beforeEach(() => {
        jest.clearAllMocks();
        nativeTheme.themeSource = 'system';
        ServerManager.removeAllListeners();

        const {EventEmitter} = jest.requireActual('events');

        mockWebContents = new EventEmitter();
        mockWebContents.send = jest.fn();
        mockWebContents.id = 1;

        mockWebContents2 = new EventEmitter();
        mockWebContents2.send = jest.fn();
        mockWebContents2.id = 2;

        // Mock getAllServers to return empty array by default
        ServerManager.getAllServers.mockReturnValue([]);

        // Mock ViewManager.getViewsByServerId to return empty array by default
        ViewManager.getViewsByServerId.mockReturnValue([]);

        themeManager = new ThemeManager();
    });

    afterEach(() => {
        // Clean up event listeners to avoid memory leaks
        ipcMain.removeAllListeners();
        ViewManager.mockViewManager.removeAllListeners();
        jest.restoreAllMocks();
        jest.resetAllMocks();
    });

    describe('registerMainWindowView', () => {
        it('should add webContents to mainWindowViews', () => {
            themeManager.registerMainWindowView(mockWebContents);

            expect(themeManager.mainWindowViews.has(mockWebContents)).toBe(true);
        });

        it('should remove webContents from mainWindowViews when destroyed', () => {
            themeManager.registerMainWindowView(mockWebContents);

            // Emit the destroyed event
            mockWebContents.emit('destroyed');

            expect(themeManager.mainWindowViews.has(mockWebContents)).toBe(false);
        });
    });

    describe('registerPopoutView', () => {
        it('should add webContents to popoutViews for viewId', () => {
            const viewId = 'test-view-id';
            themeManager.registerPopoutView(mockWebContents, viewId);

            expect(themeManager.popoutViews.has(viewId)).toBe(true);
            expect(themeManager.popoutViews.get(viewId).has(mockWebContents)).toBe(true);
        });

        it('should remove webContents from popoutViews when destroyed', () => {
            const viewId = 'test-view-id';
            themeManager.registerPopoutView(mockWebContents, viewId);

            // Emit the destroyed event
            mockWebContents.emit('destroyed');

            expect(themeManager.popoutViews.get(viewId).has(mockWebContents)).toBe(false);
        });
    });

    describe('handleEmitConfiguration', () => {
        it('should send DARK_MODE_CHANGE to all main window views', () => {
            themeManager.registerMainWindowView(mockWebContents);
            themeManager.registerMainWindowView(mockWebContents2);

            const config = {darkMode: true};
            themeManager.handleEmitConfiguration({}, config);

            expect(mockWebContents.send).toHaveBeenCalledWith(DARK_MODE_CHANGE, true);
            expect(mockWebContents2.send).toHaveBeenCalledWith(DARK_MODE_CHANGE, true);
        });

        it('should send DARK_MODE_CHANGE to all popout views', () => {
            const viewId = 'test-view-id';
            themeManager.registerPopoutView(mockWebContents, viewId);
            themeManager.registerPopoutView(mockWebContents2, viewId);

            const config = {darkMode: false};
            themeManager.handleEmitConfiguration({}, config);

            expect(mockWebContents.send).toHaveBeenCalledWith(DARK_MODE_CHANGE, false);
            expect(mockWebContents2.send).toHaveBeenCalledWith(DARK_MODE_CHANGE, false);
        });

        it('should sync all servers when themeSyncing is enabled', () => {
            const mockServers = [
                {id: 'server-1', theme: {primary: '#111111'}},
                {id: 'server-2', theme: {primary: '#222222'}},
            ];
            ServerManager.getAllServers.mockReturnValue(mockServers);
            const handleServerThemeChangedSpy = jest.spyOn(themeManager, 'handleServerThemeChanged');

            const config = {darkMode: true};
            themeManager.handleEmitConfiguration({}, config);

            expect(handleServerThemeChangedSpy).toHaveBeenCalledWith('server-1');
            expect(handleServerThemeChangedSpy).toHaveBeenCalledWith('server-2');
        });

        it('should reset all themes and keep following the OS on server switches when themeSyncing is disabled', () => {
            // Mock Config.themeSyncing to be false
            const Config = require('common/config');
            const originalThemeSyncing = Config.themeSyncing;
            Config.themeSyncing = false;

            try {
                themeManager.registerMainWindowView(mockWebContents);
                themeManager.registerPopoutView(mockWebContents2, 'test-view-id');
                nativeTheme.themeSource = 'light';

                const config = {darkMode: true};
                themeManager.handleEmitConfiguration({}, config);

                expect(mockWebContents.send).toHaveBeenCalledWith(RESET_THEME);
                expect(mockWebContents2.send).toHaveBeenCalledWith(RESET_THEME);
                expect(nativeTheme.themeSource).toBe('system');

                const theme = {centerChannelBg: '#222222'};
                ServerManager.getCurrentServerId.mockReturnValue('other-server');
                ServerManager.getServer.mockReturnValue({theme});
                ServerManager.emit(SERVER_SWITCHED, 'other-server');

                expect(nativeTheme.themeSource).toBe('system');
                expect(mockWebContents.send).not.toHaveBeenCalledWith(UPDATE_THEME, theme);
            } finally {
                // Restore original value
                Config.themeSyncing = originalThemeSyncing;
            }
        });

        it('should still send dark mode changes when themeSyncing is disabled', () => {
            // Mock Config.themeSyncing to be false
            const Config = require('common/config');
            const originalThemeSyncing = Config.themeSyncing;
            Config.themeSyncing = false;

            try {
                themeManager.registerMainWindowView(mockWebContents);
                themeManager.registerPopoutView(mockWebContents2, 'test-view-id');

                const config = {darkMode: false};
                themeManager.handleEmitConfiguration({}, config);

                expect(mockWebContents.send).toHaveBeenCalledWith(DARK_MODE_CHANGE, false);
                expect(mockWebContents2.send).toHaveBeenCalledWith(DARK_MODE_CHANGE, false);
            } finally {
                // Restore original value
                Config.themeSyncing = originalThemeSyncing;
            }
        });
    });

    describe('handleServerThemeChanged', () => {
        beforeEach(() => {
            themeManager.registerMainWindowView(mockWebContents);
            themeManager.registerPopoutView(mockWebContents2, 'test-view-id');
        });

        it('should update main views when server theme changes', () => {
            const updateMainViewsSpy = jest.spyOn(themeManager, 'updateMainViews');
            const mockViews = [{id: 'test-view-id', type: 'window'}];
            ViewManager.getViewsByServerId.mockReturnValue(mockViews);

            themeManager.handleServerThemeChanged('test-server-id');

            expect(updateMainViewsSpy).toHaveBeenCalled();
        });

        it('should send UPDATE_THEME to popout views when server has theme', () => {
            const mockServer = {theme: {primary: '#123456'}};
            ServerManager.getServer.mockReturnValue(mockServer);
            const mockViews = [{id: 'test-view-id', type: 'window'}];
            ViewManager.getViewsByServerId.mockReturnValue(mockViews);

            themeManager.handleServerThemeChanged('test-server-id');

            expect(mockWebContents2.send).toHaveBeenCalledWith(UPDATE_THEME, mockServer.theme);
        });

        it('should send RESET_THEME to popout views when server has no theme', () => {
            ServerManager.getServer.mockReturnValue({theme: null});
            const mockViews = [{id: 'test-view-id', type: 'window'}];
            ViewManager.getViewsByServerId.mockReturnValue(mockViews);

            themeManager.handleServerThemeChanged('test-server-id');

            expect(mockWebContents2.send).toHaveBeenCalledWith(RESET_THEME);
        });

        it('should send RESET_THEME to popout views when server does not exist', () => {
            ServerManager.getServer.mockReturnValue(null);
            const mockViews = [{id: 'test-view-id', type: 'window'}];
            ViewManager.getViewsByServerId.mockReturnValue(mockViews);

            themeManager.handleServerThemeChanged('test-server-id');

            expect(mockWebContents2.send).toHaveBeenCalledWith(RESET_THEME);
        });

        it('should not send to popout views for different server', () => {
            const mockServer = {theme: {primary: '#123456'}};
            ServerManager.getServer.mockReturnValue(mockServer);
            ViewManager.getViewsByServerId.mockReturnValue([]);

            themeManager.handleServerThemeChanged('different-server-id');

            expect(mockWebContents2.send).not.toHaveBeenCalled();
        });
    });

    describe('updateMainViews', () => {
        beforeEach(() => {
            themeManager.registerMainWindowView(mockWebContents);
            themeManager.registerMainWindowView(mockWebContents2);
        });

        it('should send RESET_THEME when no current server', () => {
            ServerManager.getCurrentServerId.mockReturnValue(null);

            themeManager.updateMainViews();

            expect(mockWebContents.send).toHaveBeenCalledWith(RESET_THEME);
            expect(mockWebContents2.send).toHaveBeenCalledWith(RESET_THEME);
        });

        it('should send RESET_THEME when server has no theme', () => {
            ServerManager.getCurrentServerId.mockReturnValue('test-server-id');
            ServerManager.getServer.mockReturnValue({theme: null});

            themeManager.updateMainViews();

            expect(mockWebContents.send).toHaveBeenCalledWith(RESET_THEME);
            expect(mockWebContents2.send).toHaveBeenCalledWith(RESET_THEME);
        });

        it('should send RESET_THEME when server does not exist', () => {
            ServerManager.getCurrentServerId.mockReturnValue('test-server-id');
            ServerManager.getServer.mockReturnValue(null);

            themeManager.updateMainViews();

            expect(mockWebContents.send).toHaveBeenCalledWith(RESET_THEME);
            expect(mockWebContents2.send).toHaveBeenCalledWith(RESET_THEME);
        });

        it('should send UPDATE_THEME when server has theme', () => {
            const mockTheme = {primary: '#123456'};
            ServerManager.getCurrentServerId.mockReturnValue('test-server-id');
            ServerManager.getServer.mockReturnValue({theme: mockTheme});

            themeManager.updateMainViews();

            expect(mockWebContents.send).toHaveBeenCalledWith(UPDATE_THEME, mockTheme);
            expect(mockWebContents2.send).toHaveBeenCalledWith(UPDATE_THEME, mockTheme);
        });
    });

    describe('native theme source', () => {
        it.each(['light', 'dark'])('releases a pinned %s source when the active server follows the OS', (source) => {
            const theme = {isUsingSystemTheme: true, centerChannelBg: '#222222'};
            ServerManager.getCurrentServerId.mockReturnValue('active');
            ServerManager.getServer.mockReturnValue({theme});
            themeManager.registerMainWindowView(mockWebContents);
            nativeTheme.themeSource = source;
            const writeSource = jest.spyOn(nativeTheme, 'themeSource', 'set');

            ServerManager.emit(SERVER_THEME_CHANGED, 'active');
            ServerManager.emit(SERVER_THEME_CHANGED, 'active');

            expect(nativeTheme.themeSource).toBe('system');
            expect(writeSource).toHaveBeenCalledTimes(1);
            expect(mockWebContents.send).toHaveBeenCalledWith(UPDATE_THEME, theme);
        });

        it.each([
            [{isUsingSystemTheme: false, centerChannelBg: '#ffffff'}, 'light'],
            [{centerChannelBg: '#222222'}, 'dark'],
        ])('uses the background of an explicit or legacy theme %j', (theme, expectedSource) => {
            ServerManager.getCurrentServerId.mockReturnValue('active');
            ServerManager.getServer.mockReturnValue({theme});
            const writeSource = jest.spyOn(nativeTheme, 'themeSource', 'set');

            ServerManager.emit(SERVER_THEME_CHANGED, 'active');
            ServerManager.emit(SERVER_THEME_CHANGED, 'active');

            expect(nativeTheme.themeSource).toBe(expectedSource);
            expect(writeSource).toHaveBeenCalledTimes(1);
        });

        it('changes the source only when the active server changes appearance', () => {
            const servers = {
                custom: {theme: {centerChannelBg: '#222222'}},
                automatic: {theme: {isUsingSystemTheme: true}},
            };
            ServerManager.getServer.mockImplementation((id) => servers[id]);
            ServerManager.getCurrentServerId.mockReturnValue('custom');
            const writeSource = jest.spyOn(nativeTheme, 'themeSource', 'set');

            ServerManager.emit(SERVER_SWITCHED, 'custom');
            ServerManager.emit(SERVER_THEME_CHANGED, 'automatic');
            expect(nativeTheme.themeSource).toBe('dark');
            ServerManager.getCurrentServerId.mockReturnValue('automatic');
            ServerManager.emit(SERVER_SWITCHED, 'automatic');
            expect(nativeTheme.themeSource).toBe('system');
            ServerManager.getCurrentServerId.mockReturnValue('custom');
            ServerManager.emit(SERVER_SWITCHED, 'custom');

            expect(writeSource.mock.calls).toEqual([['dark'], ['system'], ['dark']]);
        });

        it('updates popout chrome without writing the native theme source', () => {
            themeManager.registerPopoutView(mockWebContents, 'popout');
            const theme = {isUsingSystemTheme: true};
            nativeTheme.themeSource = 'dark';
            const writeSource = jest.spyOn(nativeTheme, 'themeSource', 'set');

            themeManager.updatePopoutTheme('popout', theme);

            expect(mockWebContents.send).toHaveBeenCalledWith(UPDATE_THEME, theme);
            expect(writeSource).not.toHaveBeenCalled();
        });
    });

    describe('handleGetTheme', () => {
        it('should return theme for popout view', () => {
            const viewId = 'test-view-id';
            const mockTheme = {primary: '#123456'};
            const mockServer = {theme: mockTheme};

            themeManager.registerPopoutView(mockWebContents, viewId);
            ServerManager.getServer.mockReturnValue(mockServer);

            const event = {sender: mockWebContents};
            const result = themeManager.handleGetTheme(event);

            expect(result).toBe(mockTheme);
        });

        it('should return undefined for popout view when server does not exist', () => {
            const viewId = 'test-view-id';

            themeManager.registerPopoutView(mockWebContents, viewId);
            ServerManager.getServer.mockReturnValue(null);

            const event = {sender: mockWebContents};
            const result = themeManager.handleGetTheme(event);

            expect(result).toBeUndefined();
        });

        it('should return theme for main window view', () => {
            const mockTheme = {primary: '#123456'};
            const mockServer = {theme: mockTheme};

            ServerManager.getCurrentServerId.mockReturnValue('test-server-id');
            ServerManager.getServer.mockReturnValue(mockServer);

            const event = {sender: mockWebContents};
            const result = themeManager.handleGetTheme(event);

            expect(result).toBe(mockTheme);
        });

        it('should return undefined for main window when no current server', () => {
            ServerManager.getCurrentServerId.mockReturnValue(null);

            const event = {sender: mockWebContents};
            const result = themeManager.handleGetTheme(event);

            expect(result).toBeUndefined();
        });

        it('should return undefined for main window when server does not exist', () => {
            ServerManager.getCurrentServerId.mockReturnValue('test-server-id');
            ServerManager.getServer.mockReturnValue(null);

            const event = {sender: mockWebContents};
            const result = themeManager.handleGetTheme(event);

            expect(result).toBeUndefined();
        });
    });
});
