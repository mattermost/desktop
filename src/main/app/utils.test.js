// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {app, screen, session} from 'electron';

import MainWindow from 'app/mainWindow/mainWindow';
import MessageModal from 'app/mainWindow/modals/messageModal';
import {MattermostServer} from 'common/servers/MattermostServer';
import ServerManager from 'common/servers/serverManager';
import PreAuthManager from 'main/security/preAuthManager';
import {ServerInfo} from 'main/server/serverInfo';

import {clearAllData, clearDataForServer, getDeeplinkingURL, resizeScreen, updateServerInfos} from './utils';

jest.mock('fs', () => ({
    readFileSync: jest.fn(),
    writeFileSync: jest.fn(),
    existsSync: jest.fn(),
    cpSync: jest.fn(),
}));

jest.mock('electron', () => ({
    app: {
        name: 'Mattermost',
        getPath: () => '/path/to/data',
        getAppPath: () => '/path/to/app',
        relaunch: jest.fn(),
        exit: jest.fn(),
    },
    nativeImage: {
        createFromPath: jest.fn(),
    },
    dialog: {
        showOpenDialogSync: jest.fn(),
        showMessageBoxSync: jest.fn(),
    },
    screen: {
        getAllDisplays: jest.fn(),
    },
    session: {
        defaultSession: {
            clearData: jest.fn().mockResolvedValue(undefined),
            clearAuthCache: jest.fn().mockResolvedValue(undefined),
            clearCodeCaches: jest.fn().mockResolvedValue(undefined),
            clearHostResolverCache: jest.fn().mockResolvedValue(undefined),
        },
    },
}));

jest.mock('electron-is-dev', () => false);

jest.mock('common/config', () => ({
    setServers: jest.fn(),
}));
jest.mock('common/JsonFileManager');

jest.mock('main/updateNotifier', () => ({}));
jest.mock('main/constants', () => ({
    updatePaths: jest.fn(),
    secureStoragePath: '/path/to/secure',
}));
jest.mock('main/i18nManager', () => ({
    localizeMessage: jest.fn(),
}));
jest.mock('app/menus', () => ({
    refreshMenu: jest.fn(),
}));
jest.mock('app/views/webContentsManager', () => ({
    on: jest.fn(),
}));
jest.mock('app/mainWindow/mainWindow', () => ({
    get: jest.fn(),
    getSize: jest.fn(),
    on: jest.fn(),
}));
jest.mock('app/mainWindow/modals/messageModal', () => ({
    __esModule: true,
    default: {
        showMessageModal: jest.fn(),
        showErrorModal: jest.fn(),
    },
}));

jest.mock('app/tabs/tabManager', () => ({
    focusCurrentTab: jest.fn(),
}));

jest.mock('app/navigationManager', () => ({
    openLinkInPrimaryTab: jest.fn(),
}));

jest.mock('./initialize', () => ({
    mainProtocol: 'mattermost',
}));

jest.mock('common/servers/MattermostServer', () => ({
    MattermostServer: jest.fn().mockImplementation((config) => ({
        id: config.id || 'server-1',
        name: config.name || 'Test Server',
        url: config.url || 'http://localhost:8065',
    })),
}));

jest.mock('common/servers/serverManager', () => ({
    updateRemoteInfo: jest.fn(),
    reloadServer: jest.fn(),
}));

jest.mock('main/server/serverInfo', () => ({
    ServerInfo: jest.fn(),
}));

jest.mock('main/security/preAuthManager', () => ({
    __esModule: true,
    default: {
        clearClientCertForServer: jest.fn(),
        clearAllClientCerts: jest.fn(),
    },
}));

describe('main/app/utils', () => {
    describe('getDeeplinkingURL', () => {
        it('should return undefined if deeplinking URL is not last argument', () => {
            expect(getDeeplinkingURL(['mattermost', 'mattermost://server-1.com', '--oops'])).toBeUndefined();
        });

        it('should return undefined if deeplinking URL is not valid', () => {
            expect(getDeeplinkingURL(['mattermost', 'mattermost://,a<lolbad'])).toBeUndefined();
        });

        it('should return url if deeplinking URL is valid', () => {
            expect(getDeeplinkingURL(['mattermost', 'mattermost://server-1.com'])).toBe('mattermost://server-1.com');
        });
    });

    describe('resizeScreen', () => {
        beforeEach(() => {
            screen.getAllDisplays.mockReturnValue([{
                workArea: {
                    x: 400,
                    y: 300,
                    width: 1920,
                    height: 1080,
                },
            }]);
        });
        it('should keep the same position if it is within a display', () => {
            const browserWindow = {
                getPosition: () => [500, 400],
                getSize: () => [1280, 720],
                setPosition: jest.fn(),
                center: jest.fn(),
                once: jest.fn(),
            };
            resizeScreen(browserWindow);
            expect(browserWindow.setPosition).toHaveBeenCalledWith(500, 400);
        });

        it('should keep the same position if it is halfway within a display', () => {
            let browserWindow = {
                getPosition: () => [1680, 400],
                getSize: () => [1280, 720],
                setPosition: jest.fn(),
                center: jest.fn(),
                once: jest.fn(),
            };
            resizeScreen(browserWindow);
            expect(browserWindow.setPosition).toHaveBeenCalledWith(1680, 400);

            browserWindow = {
                getPosition: () => [500, 1020],
                getSize: () => [1280, 720],
                setPosition: jest.fn(),
                center: jest.fn(),
                once: jest.fn(),
            };
            resizeScreen(browserWindow);
            expect(browserWindow.setPosition).toHaveBeenCalledWith(500, 1020);
        });

        it('should center if it is outside a display', () => {
            const browserWindow = {
                getPosition: () => [2400, 2000],
                getSize: () => [1280, 720],
                setPosition: jest.fn(),
                center: jest.fn(),
                once: jest.fn(),
            };
            resizeScreen(browserWindow);
            expect(browserWindow.setPosition).not.toHaveBeenCalled();
            expect(browserWindow.center).toHaveBeenCalled();
        });

        it('should snap to main window if it exists', () => {
            MainWindow.get.mockReturnValue({
                getPosition: () => [450, 350],
                getSize: () => [1280, 720],
            });
            const browserWindow = {
                getPosition: () => [500, 400],
                getSize: () => [1280, 720],
                setPosition: jest.fn(),
                center: jest.fn(),
                once: jest.fn(),
            };
            resizeScreen(browserWindow);
            expect(browserWindow.setPosition).toHaveBeenCalledWith(450, 350);
        });

        it('should snap to the middle of the main window', () => {
            MainWindow.get.mockReturnValue({
                getPosition: () => [450, 350],
                getSize: () => [1280, 720],
            });
            const browserWindow = {
                getPosition: () => [500, 400],
                getSize: () => [800, 600],
                setPosition: jest.fn(),
                center: jest.fn(),
                once: jest.fn(),
            };
            resizeScreen(browserWindow);
            expect(browserWindow.setPosition).toHaveBeenCalledWith(690, 410);
        });

        it('should never return non-integer value', () => {
            MainWindow.get.mockReturnValue({
                getPosition: () => [450, 350],
                getSize: () => [1280, 720],
            });
            const browserWindow = {
                getPosition: () => [450, 350],
                getSize: () => [1281, 721],
                setPosition: jest.fn(),
                center: jest.fn(),
                once: jest.fn(),
            };
            resizeScreen(browserWindow);
            expect(browserWindow.setPosition).toHaveBeenCalledWith(449, 349);
        });

        it('should keep position when the window midpoint is on a second display', () => {
            MainWindow.get.mockReturnValue(undefined);
            screen.getAllDisplays.mockReturnValue([
                {
                    workArea: {
                        x: 0,
                        y: 0,
                        width: 1920,
                        height: 1080,
                    },
                },
                {
                    workArea: {
                        x: 1920,
                        y: 0,
                        width: 1920,
                        height: 1080,
                    },
                },
            ]);
            const browserWindow = {
                getPosition: () => [2200, 100],
                getSize: () => [1280, 720],
                setPosition: jest.fn(),
                center: jest.fn(),
                once: jest.fn(),
            };
            resizeScreen(browserWindow);
            expect(browserWindow.setPosition).toHaveBeenCalledWith(2200, 100);
            expect(browserWindow.center).not.toHaveBeenCalled();
        });
    });

    describe('updateServerInfos', () => {
        beforeEach(() => {
            jest.clearAllMocks();
        });

        it('should catch error when ServerInfo.fetchRemoteInfo throws', async () => {
            const mockServer = new MattermostServer({id: 'server-1', name: 'Test Server', url: 'http://localhost:8065'});
            const mockError = new Error('Network error');
            const mockServerInfoInstance = {
                fetchRemoteInfo: jest.fn().mockRejectedValue(mockError),
            };
            ServerInfo.mockImplementation(() => mockServerInfoInstance);

            await updateServerInfos([mockServer]);

            expect(mockServerInfoInstance.fetchRemoteInfo).toHaveBeenCalled();
            expect(ServerManager.updateRemoteInfo).not.toHaveBeenCalled();
        });

        it('should record the server as unvalidated when the site URL cannot be parsed', async () => {
            const mockServer = new MattermostServer({id: 'server-1', name: 'Test Server', url: 'http://localhost:8065'});
            const data = {siteURL: 'not-a-url'};
            const mockServerInfoInstance = {
                fetchRemoteInfo: jest.fn().mockResolvedValue(data),
                fetchConfigData: jest.fn(),
            };
            ServerInfo.mockImplementation(() => mockServerInfoInstance);

            await updateServerInfos([mockServer]);

            expect(MattermostServer).not.toHaveBeenCalledWith({name: 'temp', url: 'not-a-url'}, false);
            expect(mockServerInfoInstance.fetchConfigData).not.toHaveBeenCalled();
            expect(ServerManager.updateRemoteInfo).toHaveBeenCalledWith('server-1', data, false);
        });

        it('should record the server as validated when the site URL matches', async () => {
            const mockServer = new MattermostServer({id: 'server-1', name: 'Test Server', url: 'http://localhost:8065'});
            const data = {siteURL: 'http://localhost:8065'};
            const mockServerInfoInstance = {
                fetchRemoteInfo: jest.fn().mockResolvedValue(data),
                fetchConfigData: jest.fn().mockResolvedValue(data),
            };
            ServerInfo.mockImplementation(() => mockServerInfoInstance);

            await updateServerInfos([mockServer]);

            expect(MattermostServer).toHaveBeenCalledWith({name: 'temp', url: 'http://localhost:8065/'}, false);
            expect(ServerManager.updateRemoteInfo).toHaveBeenCalledWith('server-1', data, true);
        });
    });

    describe('clear data actions', () => {
        beforeEach(() => {
            jest.clearAllMocks();
            MainWindow.get.mockReturnValue({});
            session.defaultSession.clearData.mockResolvedValue(undefined);
            session.defaultSession.clearAuthCache.mockResolvedValue(undefined);
            session.defaultSession.clearCodeCaches.mockResolvedValue(undefined);
            session.defaultSession.clearHostResolverCache.mockResolvedValue(undefined);
            PreAuthManager.clearClientCertForServer.mockResolvedValue(undefined);
            PreAuthManager.clearAllClientCerts.mockResolvedValue(undefined);
        });

        it.each([
            ['clearDataForServer confirmed', {action: 'server', response: 0, expectCleared: true}],
            ['clearDataForServer cancelled', {action: 'server', response: 1, expectCleared: false}],
            ['clearAllData confirmed', {action: 'all', response: 0, expectCleared: true}],
            ['clearAllData cancelled', {action: 'all', response: 1, expectCleared: false}],
        ])('should clear remembered client certificates when %s', async (_, {action, response, expectCleared}) => {
            const removeListenersSpy = jest.spyOn(process, 'removeAllListeners').mockImplementation(() => process);
            MessageModal.showMessageModal.mockResolvedValue({response});
            const server = {id: 'server-1', name: 'Test Server', url: new URL('https://configured.example.com/')};

            try {
                if (action === 'server') {
                    await clearDataForServer(server);
                    if (expectCleared) {
                        expect(PreAuthManager.clearClientCertForServer).toHaveBeenCalledWith(server);
                        expect(ServerManager.reloadServer).toHaveBeenCalledWith('server-1');
                    } else {
                        expect(PreAuthManager.clearClientCertForServer).not.toHaveBeenCalled();
                        expect(ServerManager.reloadServer).not.toHaveBeenCalled();
                    }
                } else {
                    await clearAllData();
                    if (expectCleared) {
                        expect(PreAuthManager.clearAllClientCerts).toHaveBeenCalledTimes(1);
                        expect(app.relaunch).toHaveBeenCalledTimes(1);
                        expect(app.exit).toHaveBeenCalledTimes(1);
                    } else {
                        expect(PreAuthManager.clearAllClientCerts).not.toHaveBeenCalled();
                        expect(app.relaunch).not.toHaveBeenCalled();
                    }
                }
            } finally {
                removeListenersSpy.mockRestore();
            }
        });
    });
});
