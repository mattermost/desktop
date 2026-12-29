// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import fs from 'fs';
import path from 'path';

import {BrowserWindow, screen, app, ipcMain} from 'electron';

import {SELECT_NEXT_TAB, SELECT_PREVIOUS_TAB, UPDATE_SHORTCUT_MENU, MAIN_WINDOW_CLOSE_CONFIRM} from 'common/communication';
import Config from 'common/config';
import {DEFAULT_WINDOW_HEIGHT, DEFAULT_WINDOW_WIDTH} from 'common/utils/constants';
import * as Validator from 'common/Validator';

import {MainWindow} from './mainWindow';

import ContextMenu from '../../main/contextMenu';
import {isInsideRectangle} from '../../main/utils';

jest.mock('path', () => ({
    join: jest.fn(),
    resolve: jest.fn(),
}));

jest.mock('electron', () => ({
    app: {
        getAppPath: jest.fn(),
        getPath: jest.fn(),
        hide: jest.fn(),
        quit: jest.fn(),
        relaunch: jest.fn(),
    },
    BrowserWindow: jest.fn(),
    ipcMain: {
        handle: jest.fn(),
        on: jest.fn(),
        emit: jest.fn(),
    },
    screen: {
        getDisplayMatching: jest.fn(),
        getPrimaryDisplay: jest.fn(),
    },
}));

jest.mock('common/config', () => ({
    set: jest.fn(),
}));
jest.mock('common/utils/util', () => ({
    isVersionGreaterThanOrEqualTo: jest.fn(),
}));

jest.mock('fs', () => ({
    readFileSync: jest.fn(),
    writeFileSync: jest.fn(),
}));

jest.mock('common/Validator', () => ({
    validateBoundsInfo: jest.fn(),
}));

jest.mock('main/contextMenu', () => jest.fn());

jest.mock('main/utils', () => ({
    isInsideRectangle: jest.fn(),
    getLocalPreload: jest.fn(),
    isKDE: jest.fn(),
}));

jest.mock('main/i18nManager', () => ({
    localizeMessage: jest.fn(),
}));
jest.mock('main/performanceMonitor', () => ({
    registerView: jest.fn(),
}));

jest.mock('app/views/loadingScreen', () => ({
    LoadingScreen: jest.fn().mockImplementation(() => ({
        show: jest.fn(),
        fade: jest.fn(),
        destroy: jest.fn(),
        registerThemeManager: jest.fn(),
    })),
}));

jest.mock('app/views/urlView', () => ({
    URLView: jest.fn().mockImplementation(() => ({
        show: jest.fn(),
        destroy: jest.fn(),
        registerThemeManager: jest.fn(),
    })),
}));

describe('main/windows/mainWindow', () => {
    describe('init', () => {
        const baseWindow = {
            setMenuBarVisibility: jest.fn(),
            setAutoHideMenuBar: jest.fn(),
            loadURL: jest.fn(),
            once: jest.fn(),
            on: jest.fn(),
            maximize: jest.fn(),
            show: jest.fn(),
            hide: jest.fn(),
            blur: jest.fn(),
            minimize: jest.fn(),
            webContents: {
                on: jest.fn(),
                once: jest.fn(),
                send: jest.fn(),
                setWindowOpenHandler: jest.fn(),
                zoomLevel: 0,
                isDestroyed: jest.fn(() => false),
            },
            contentView: {
                on: jest.fn(),
            },
            isMaximized: jest.fn(),
            isFullScreen: jest.fn(),
            getBounds: jest.fn(),
            getNormalBounds: jest.fn(),
            isMinimized: jest.fn().mockReturnValue(false),
            isDestroyed: jest.fn(() => false),
        };

        beforeEach(() => {
            baseWindow.loadURL.mockImplementation(() => ({
                catch: jest.fn(),
            }));
            BrowserWindow.mockImplementation(() => baseWindow);
            fs.readFileSync.mockImplementation(() => '{"x":400,"y":300,"width":1280,"height":700,"maximized":false,"fullscreen":false}');
            path.join.mockImplementation(() => 'anyfile.txt');
            const primaryDisplay = {id: 1, scaleFactor: 1, bounds: {x: 0, y: 0, width: 1920, height: 1080}};
            screen.getDisplayMatching.mockReturnValue(primaryDisplay);
            screen.getPrimaryDisplay.mockReturnValue(primaryDisplay);
            isInsideRectangle.mockReturnValue(true);
            Validator.validateBoundsInfo.mockImplementation((data) => data);
            ContextMenu.mockImplementation(() => ({
                reload: jest.fn(),
            }));
        });

        afterEach(() => {
            jest.clearAllMocks();
        });

        it('should set window size using bounds read from file', () => {
            const mainWindow = new MainWindow();
            mainWindow.init();
            expect(BrowserWindow).toHaveBeenCalledWith(expect.objectContaining({
                x: 400,
                y: 300,
                width: 1280,
                height: 700,
                maximized: false,
                fullscreen: false,
            }));
        });

        it('should set scaled window size on Windows using bounds read from file for non-primary monitor', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'win32',
            });

            screen.getDisplayMatching.mockImplementation(() => ({id: 2, scaleFactor: 2, bounds: {x: 0, y: 0, width: 1920, height: 1080}}));
            const mainWindow = new MainWindow();
            mainWindow.init();
            expect(BrowserWindow).toHaveBeenCalledWith(expect.objectContaining({
                x: 400,
                y: 300,
                width: 640,
                height: 350,
                maximized: false,
                fullscreen: false,
            }));

            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
        });

        it('should NOT set scaled window size on Windows using bounds read from file for primary monitor', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'win32',
            });

            screen.getDisplayMatching.mockImplementation(() => ({id: 1, scaleFactor: 2, bounds: {x: 0, y: 0, width: 1920, height: 1080}}));
            const mainWindow = new MainWindow();
            mainWindow.init();
            expect(BrowserWindow).toHaveBeenCalledWith(expect.objectContaining({
                x: 400,
                y: 300,
                width: 1280,
                height: 700,
                maximized: false,
                fullscreen: false,
            }));

            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
        });

        it('should NOT set scaled window size on Mac using bounds read from file for non-primary monitor', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'darwin',
            });

            screen.getDisplayMatching.mockImplementation(() => ({id: 2, scaleFactor: 2, bounds: {x: 0, y: 0, width: 1920, height: 1080}}));
            const mainWindow = new MainWindow();
            mainWindow.init();
            expect(BrowserWindow).toHaveBeenCalledWith(expect.objectContaining({
                x: 400,
                y: 300,
                width: 1280,
                height: 700,
                maximized: false,
                fullscreen: false,
            }));

            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
        });

        it('should set default window size when failing to read bounds from file', () => {
            fs.readFileSync.mockImplementation(() => 'just a bunch of garbage');
            const mainWindow = new MainWindow();
            mainWindow.init();
            expect(BrowserWindow).toHaveBeenCalledWith(expect.objectContaining({
                width: DEFAULT_WINDOW_WIDTH,
                height: DEFAULT_WINDOW_HEIGHT,
            }));
        });

        it('should set default window size when bounds are outside the normal screen', () => {
            fs.readFileSync.mockImplementation(() => '{"x":-400,"y":-300,"width":1280,"height":700,"maximized":false,"fullscreen":false}');
            isInsideRectangle.mockReturnValue(false);
            const mainWindow = new MainWindow();
            mainWindow.init();
            expect(BrowserWindow).toHaveBeenCalledWith(expect.objectContaining({
                width: DEFAULT_WINDOW_WIDTH,
                height: DEFAULT_WINDOW_HEIGHT,
            }));
        });

        it('should set default window size when saved bounds were on a disconnected monitor', () => {
            fs.readFileSync.mockImplementation(() => '{"x":1920,"y":0,"width":1280,"height":700,"maximized":false,"fullscreen":false}');
            screen.getDisplayMatching.mockImplementation(() => ({id: 1, scaleFactor: 1, bounds: {x: 0, y: 0, width: 1920, height: 1080}}));
            isInsideRectangle.mockReturnValue(false);
            const mainWindow = new MainWindow();
            mainWindow.init();
            expect(BrowserWindow).toHaveBeenCalledWith(expect.objectContaining({
                width: DEFAULT_WINDOW_WIDTH,
                height: DEFAULT_WINDOW_HEIGHT,
            }));
        });

        it('should reset zoom level and maximize if applicable on ready-to-show', () => {
            const window = {
                ...baseWindow,
                webContents: {
                    ...baseWindow.webContents,
                    once: jest.fn().mockImplementation((event, cb) => {
                        if (event === 'did-finish-load') {
                            cb();
                        }
                    }),
                },
            };
            BrowserWindow.mockImplementation(() => window);
            fs.readFileSync.mockImplementation(() => '{"x":400,"y":300,"width":1280,"height":700,"maximized":true,"fullscreen":false}');
            Config.hideOnStart = false;
            const mainWindow = new MainWindow();
            mainWindow.init();
            expect(window.webContents.zoomLevel).toStrictEqual(0);
            expect(window.maximize).toBeCalled();
        });

        it('should not show window on ready-to-show', () => {
            const window = {
                ...baseWindow,
                once: jest.fn().mockImplementation((event, cb) => {
                    if (event === 'ready-to-show') {
                        cb();
                    }
                }),
            };
            BrowserWindow.mockImplementation(() => window);
            fs.readFileSync.mockImplementation(() => '{"x":400,"y":300,"width":1280,"height":700,"maximized":true,"fullscreen":false}');
            Config.hideOnStart = true;
            const mainWindow = new MainWindow();
            mainWindow.init();
            expect(window.show).not.toHaveBeenCalled();
        });

        it('should save window state on close if the app will quit', () => {
            global.willAppQuit = true;
            const window = {
                ...baseWindow,
                on: jest.fn().mockImplementation((event, cb) => {
                    if (event === 'close') {
                        cb({preventDefault: jest.fn()});
                    }
                }),
            };
            BrowserWindow.mockImplementation(() => window);
            const mainWindow = new MainWindow();
            mainWindow.init();
            global.willAppQuit = false;
            expect(fs.writeFileSync).toHaveBeenCalled();
        });

        it('should hide window on close for Windows if app wont quit and config item is set', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'win32',
            });
            const window = {
                ...baseWindow,
                on: jest.fn().mockImplementation((event, cb) => {
                    if (event === 'close') {
                        cb({preventDefault: jest.fn()});
                    }
                }),
            };
            BrowserWindow.mockImplementation(() => window);
            Config.minimizeToTray = true;
            Config.alwaysMinimize = true;
            const mainWindow = new MainWindow();
            mainWindow.init();
            Config.minimizeToTray = false;
            Config.alwaysMinimize = false;
            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
            expect(window.hide).toHaveBeenCalled();
        });

        it('should close app on close window for Windows if app wont quit and config item is not set', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'win32',
            });
            const window = {
                ...baseWindow,
                on: jest.fn().mockImplementation((event, cb) => {
                    if (event === 'close') {
                        cb({preventDefault: jest.fn()});
                    }
                }),
            };
            BrowserWindow.mockImplementation(() => window);
            Config.alwaysClose = true;
            const mainWindow = new MainWindow();
            mainWindow.init();
            Config.alwaysClose = false;
            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
            expect(app.quit).toHaveBeenCalled();
        });

        it('should emit a close confirmation on Windows if app wont quit and no config item is set', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'win32',
            });
            const window = {
                ...baseWindow,
                on: jest.fn().mockImplementation((event, cb) => {
                    if (event === 'close') {
                        cb({preventDefault: jest.fn()});
                    }
                }),
            };
            BrowserWindow.mockImplementation(() => window);
            const mainWindow = new MainWindow();
            const listener = jest.fn();
            mainWindow.on(MAIN_WINDOW_CLOSE_CONFIRM, listener);
            mainWindow.init();
            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
            expect(listener).toHaveBeenCalled();
        });

        it('should hide window on close for Linux if app wont quit and config item is set', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'linux',
            });
            const window = {
                ...baseWindow,
                on: jest.fn().mockImplementation((event, cb) => {
                    if (event === 'close') {
                        cb({preventDefault: jest.fn()});
                    }
                }),
            };
            BrowserWindow.mockImplementation(() => window);
            Config.minimizeToTray = true;
            Config.alwaysMinimize = true;
            const mainWindow = new MainWindow();
            mainWindow.init();
            Config.minimizeToTray = false;
            Config.alwaysMinimize = false;
            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
            expect(window.hide).toHaveBeenCalled();
        });

        it('should close app on close window for Linux if app wont quit and config item is not set', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'linux',
            });
            const window = {
                ...baseWindow,
                on: jest.fn().mockImplementation((event, cb) => {
                    if (event === 'close') {
                        cb({preventDefault: jest.fn()});
                    }
                }),
            };
            BrowserWindow.mockImplementation(() => window);
            Config.alwaysClose = true;
            const mainWindow = new MainWindow();
            mainWindow.init();
            Config.alwaysClose = false;
            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
            expect(app.quit).toHaveBeenCalled();
        });

        it('should emit a close confirmation on Linux if app wont quit and no config item is set', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'linux',
            });
            const window = {
                ...baseWindow,
                on: jest.fn().mockImplementation((event, cb) => {
                    if (event === 'close') {
                        cb({preventDefault: jest.fn()});
                    }
                }),
            };
            BrowserWindow.mockImplementation(() => window);
            const mainWindow = new MainWindow();
            const listener = jest.fn();
            mainWindow.on(MAIN_WINDOW_CLOSE_CONFIRM, listener);
            mainWindow.init();
            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
            expect(listener).toHaveBeenCalled();
        });

        it('should hide window on close for Mac if app wont quit and window is not full screen', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'darwin',
            });
            const window = {
                ...baseWindow,
                hide: jest.fn(),
                blur: jest.fn(),
                on: jest.fn().mockImplementation((event, cb) => {
                    if (event === 'close') {
                        cb({preventDefault: jest.fn()});
                    }
                }),
            };
            BrowserWindow.mockImplementation(() => window);
            const mainWindow = new MainWindow();
            mainWindow.init();
            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
            expect(window.hide).toHaveBeenCalled();
        });

        it('should leave full screen and then hide window on close for Mac if app wont quit and window is full screen', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'darwin',
            });
            const window = {
                ...baseWindow,
                hide: jest.fn(),
                blur: jest.fn(),
                isFullScreen: jest.fn().mockImplementation(() => true),
                setFullScreen: jest.fn(),
                once: jest.fn().mockImplementation((event, cb) => {
                    if (event === 'leave-full-screen') {
                        cb();
                    }
                }),
                on: jest.fn().mockImplementation((event, cb) => {
                    if (event === 'close') {
                        cb({preventDefault: jest.fn()});
                    }
                }),
            };
            BrowserWindow.mockImplementation(() => window);
            const mainWindow = new MainWindow();
            mainWindow.init();
            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
            expect(window.once).toHaveBeenCalledWith('leave-full-screen', expect.any(Function));
            expect(window.hide).toHaveBeenCalled();
            expect(window.setFullScreen).toHaveBeenCalledWith(false);
        });

        it('should select views using alt+cmd+arrow keys on Mac', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'darwin',
            });
            const window = {
                ...baseWindow,
                webContents: {
                    ...baseWindow.webContents,
                    on: jest.fn().mockImplementation((event, cb) => {
                        if (event === 'before-input-event') {
                            cb(null, {alt: true, meta: true, key: 'ArrowRight'});
                            cb(null, {alt: true, meta: true, key: 'ArrowLeft'});
                        }
                    }),
                },
            };
            BrowserWindow.mockImplementation(() => window);
            const mainWindow = new MainWindow();
            mainWindow.init();
            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
            expect(window.webContents.send).toHaveBeenCalledWith(SELECT_NEXT_TAB);
            expect(window.webContents.send).toHaveBeenCalledWith(SELECT_PREVIOUS_TAB);
        });

        it('should register devtools-focused listener in init', () => {
            const mainWindow = new MainWindow();
            mainWindow.init();
            const onCalls = baseWindow.webContents.on.mock.calls;
            expect(onCalls.some(([e]) => e === 'devtools-focused')).toBe(true);
        });

        it('should register devtools-closed listener in init', () => {
            const mainWindow = new MainWindow();
            mainWindow.init();
            const onCalls = baseWindow.webContents.on.mock.calls;
            expect(onCalls.some(([e]) => e === 'devtools-closed')).toBe(true);
        });

        it('should emit UPDATE_SHORTCUT_MENU when devtools-focused fires', () => {
            const mainWindow = new MainWindow();
            mainWindow.init();
            const devToolsFocusedCall = baseWindow.webContents.on.mock.calls.find(([e]) => e === 'devtools-focused');
            expect(devToolsFocusedCall).toBeDefined();
            devToolsFocusedCall[1]();
            expect(ipcMain.emit).toHaveBeenCalledWith(UPDATE_SHORTCUT_MENU);
        });

        it('should emit UPDATE_SHORTCUT_MENU when devtools-closed fires', () => {
            const mainWindow = new MainWindow();
            mainWindow.init();
            const devToolsClosedCall = baseWindow.webContents.on.mock.calls.find(([e]) => e === 'devtools-closed');
            expect(devToolsClosedCall).toBeDefined();
            devToolsClosedCall[1]();
            expect(ipcMain.emit).toHaveBeenCalledWith(UPDATE_SHORTCUT_MENU);
        });
    });

    describe('show', () => {
        const mainWindow = new MainWindow();
        mainWindow.win = {
            isReady: false,
            browserWindow: {
                visible: false,
                isVisible: jest.fn(() => mainWindow.win.browserWindow.visible),
                show: jest.fn(),
                focus: jest.fn(),
                isDestroyed: jest.fn(() => false),
            },
        };
        mainWindow.init = jest.fn();

        beforeEach(() => {
            mainWindow.win.browserWindow.show.mockImplementation(() => {
                mainWindow.win.browserWindow.visible = true;
            });
        });

        afterEach(() => {
            mainWindow.win.isReady = false;
            mainWindow.win.browserWindow.visible = false;
            jest.resetAllMocks();
        });

        it('should show main window if it is exists on macOS/Linux', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'darwin',
            });
            mainWindow.win.isReady = true;
            mainWindow.show();
            expect(mainWindow.win.browserWindow.show).toHaveBeenCalled();
            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
        });

        it('should focus main window if it exists and is visible on Windows', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'win32',
            });
            mainWindow.win.isReady = true;
            mainWindow.win.browserWindow.isVisible.mockReturnValue(true);
            mainWindow.show();
            expect(mainWindow.win.browserWindow.focus).toHaveBeenCalled();
            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
        });

        it('should init if the main window does not exist', () => {
            mainWindow.show();
            expect(mainWindow.init).toHaveBeenCalled();
        });
    });

    describe('handleEmitConfiguration', () => {
        let mainWindow;
        const mockBrowserWindow = {
            setTitleBarOverlay: jest.fn(),
            webContents: {
                send: jest.fn(),
            },
        };

        beforeEach(() => {
            mainWindow = new MainWindow();
            mainWindow.win = {
                browserWindow: mockBrowserWindow,
            };
            mainWindow.getTitleBarOverlay = jest.fn().mockReturnValue({
                color: 'rgba(255, 255, 255, 0)',
                symbolColor: 'rgba(63, 67, 80, 0.64)',
                height: 40,
            });
            mainWindow.sendViewLimitUpdated = jest.fn();
        });

        afterEach(() => {
            jest.resetAllMocks();
        });

        it('should not call setTitleBarOverlay when platform is darwin', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'darwin',
            });

            mainWindow.handleEmitConfiguration();

            expect(mainWindow.sendViewLimitUpdated).toHaveBeenCalled();
            expect(mockBrowserWindow.setTitleBarOverlay).not.toHaveBeenCalled();

            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });
        });
    });
    describe('saveWindowState', () => {
        let mainWindow;
        let mockWindow;

        beforeEach(() => {
            mainWindow = new MainWindow();
            mockWindow = {
                isDestroyed: jest.fn().mockReturnValue(false),
                isMinimized: jest.fn().mockReturnValue(false),
                isMaximized: jest.fn().mockReturnValue(true),
                isFullScreen: jest.fn().mockReturnValue(false),
                getBounds: jest.fn().mockReturnValue({x: 0, y: 0, width: 1920, height: 1080}),
                getNormalBounds: jest.fn().mockReturnValue({x: 100, y: 100, width: 1280, height: 700}),
            };
        });

        afterEach(() => {
            jest.resetAllMocks();
        });

        it('should save normal bounds instead of maximized bounds', () => {
            mainWindow.saveWindowState('bounds-info.json', mockWindow);

            expect(mockWindow.getNormalBounds).toHaveBeenCalled();
            expect(mockWindow.getBounds).not.toHaveBeenCalled();
            expect(fs.writeFileSync).toHaveBeenCalledWith(
                'bounds-info.json',
                JSON.stringify({
                    x: 100,
                    y: 100,
                    width: 1280,
                    height: 700,
                    maximized: true,
                    fullscreen: false,
                }),
            );
        });

        it('should skip saving window state when minimized', () => {
            mockWindow.isMinimized.mockReturnValue(true);

            mainWindow.saveWindowState('bounds-info.json', mockWindow);

            expect(mockWindow.getNormalBounds).not.toHaveBeenCalled();
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });
    });
});
