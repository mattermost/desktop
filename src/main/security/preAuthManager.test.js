// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

'use strict';

import MainWindow from 'app/mainWindow/mainWindow';
import ModalManager from 'app/mainWindow/modals/modalManager';
import WebContentsManager from 'app/views/webContentsManager';
import ServerManager from 'common/servers/serverManager';
import {getFormattedPathName, isInternalURL, parseURL} from 'common/utils/url';
import secureStorage from 'main/secureStorage';
import {PreAuthManager} from 'main/security/preAuthManager';

jest.mock('common/utils/url', () => {
    const actualUrl = jest.requireActual('common/utils/url');
    return {
        ...actualUrl,
        isTrustedURL: () => true,
    };
});

jest.mock('electron', () => ({
    app: {
        getPath: jest.fn(),
        on: jest.fn(),
    },
    ipcMain: {
        on: jest.fn(),
    },
}));

jest.mock('app/mainWindow/mainWindow', () => ({
    get: jest.fn().mockImplementation(() => ({})),
    on: jest.fn(),
}));

jest.mock('common/views/viewManager', () => ({
    getViewByWebContentsId: jest.fn(),
}));

jest.mock('app/mainWindow/modals/modalManager', () => ({
    addModal: jest.fn(),
}));

jest.mock('app/views/webContentsManager', () => ({
    getViewByWebContentsId: jest.fn(),
}));

jest.mock('common/servers/serverManager', () => ({
    lookupServerByURL: jest.fn(),
    updatePreAuthSecret: jest.fn(),
    getServer: jest.fn(),
    getAllServers: jest.fn(() => []),
    on: jest.fn(),
}));

jest.mock('main/utils', () => ({
    getLocalPreload: (file) => file,
}));

jest.mock('app/mainWindow/mainWindow', () => ({
    get: jest.fn().mockImplementation(() => ({})),
}));

jest.mock('app/mainWindow/modals/modalManager', () => ({
    addModal: jest.fn(),
}));

jest.mock('main/utils', () => ({
    getLocalPreload: (file) => file,
}));

jest.mock('main/secureStorage', () => ({
    setSecret: jest.fn(),
    getSecret: jest.fn(),
    deleteSecret: jest.fn(),
    getAllSecretKeys: jest.fn(() => Promise.resolve([])),
}));

describe('main/preAuthManager', () => {
    describe('handleClientCert', () => {
        const preAuthManager = new PreAuthManager();
        const cert1 = {
            data: 'cert-data-1',
            issuerName: 'Test Issuer',
            subjectName: 'Test Subject 1',
            serialNumber: '0001',
            fingerprint: 'sha256/cert1',
        };
        const cert2 = {
            data: 'cert-data-2',
            issuerName: 'Test Issuer',
            subjectName: 'Test Subject 2',
            serialNumber: '0002',
            fingerprint: 'sha256/cert2',
        };
        const configuredServer = {
            id: 'server-1',
            url: new URL('https://configured.example.com/'),
        };

        beforeEach(() => {
            MainWindow.get.mockImplementation(() => ({}));
            ModalManager.addModal.mockReset();
            ServerManager.lookupServerByURL.mockReset();
            ServerManager.getServer.mockReset();
            ServerManager.getAllServers.mockReset().mockReturnValue([]);
            ServerManager.on.mockClear();
            WebContentsManager.getViewByWebContentsId.mockReset();
            secureStorage.setSecret.mockReset().mockResolvedValue(undefined);
            secureStorage.getSecret.mockReset().mockResolvedValue(null);
            secureStorage.deleteSecret.mockReset().mockResolvedValue(undefined);
            secureStorage.getAllSecretKeys.mockReset().mockResolvedValue([]);
        });

        it('should not pop modal on no certificates', () => {
            const callback = jest.fn();
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'http://someurl.com/', [], callback);
            expect(ModalManager.addModal).not.toBeCalled();
            expect(callback).not.toBeCalled();
        });

        it.each([
            ['unconfigured origin', {firstUrl: 'https://external.example.com/', server: undefined, viewServerId: undefined, modalResult: {cert: cert1}, expectCanRemember: false, expectedCallbackCert: cert1, expectPersisted: false}],
            ['unconfigured origin from a configured server view', {firstUrl: 'https://external.example.com/image.png', server: undefined, viewServerId: 'server-1', modalResult: {cert: cert1}, expectCanRemember: false, expectedCallbackCert: cert1, expectPersisted: false}],
            ['configured server on first connection', {firstUrl: 'https://configured.example.com/', server: configuredServer, viewServerId: 'server-1', modalResult: {cert: cert1}, expectCanRemember: true, expectedCallbackCert: cert1, expectPersisted: false}],
            ['cancelled selection', {firstUrl: 'https://external.example.com/', server: undefined, viewServerId: undefined, rejectModal: true, expectCanRemember: false, expectPersisted: false}],
            ['no main window available', {firstUrl: 'https://external.example.com/', server: undefined, viewServerId: undefined, noMainWindow: true}],
            ['cloned certificate from modal uses candidate entry from list', {firstUrl: 'https://configured.example.com/', server: configuredServer, viewServerId: 'server-1', modalResult: {cert: {...cert1}}, expectCanRemember: true, expectedCallbackCert: cert1, assertSameReference: true, expectPersisted: false}],
            ['certificate not in candidate list is ignored', {firstUrl: 'https://configured.example.com/', server: configuredServer, viewServerId: 'server-1', modalResult: {cert: cert2, remember: true}, expectCanRemember: true, expectedCallbackCert: undefined, expectPersisted: false}],
            ['null modal result is ignored', {firstUrl: 'https://configured.example.com/', server: configuredServer, viewServerId: 'server-1', modalResult: null, expectCanRemember: true, expectedCallbackCert: undefined, expectPersisted: false}],
            ['non-object certificate from modal is ignored', {firstUrl: 'https://configured.example.com/', server: configuredServer, viewServerId: 'server-1', modalResult: {cert: 'cert-data-1', remember: true}, expectCanRemember: true, expectedCallbackCert: undefined, expectPersisted: false}],
            ['unconfigured origin after prior selection with remember', {firstUrl: 'https://external.example.com/a', server: undefined, secondUrl: 'https://external.example.com/b', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: false}],
            ['unconfigured origin after configured server selection', {firstUrl: 'https://configured.example.com/', server: configuredServer, secondUrl: 'https://external.example.com/image.png', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['unconfigured origin with multiple candidates', {firstUrl: 'https://external.example.com/a', server: undefined, secondUrl: 'https://external.example.com/b', firstList: [cert1, cert2], secondList: [cert1, cert2], remember: true, expectSecondPrompt: true, expectPersisted: false}],
            ['configured server with remember enabled', {firstUrl: 'https://configured.example.com/', server: configuredServer, secondUrl: 'https://configured.example.com/api/v4/users', firstList: [cert1, cert2], secondList: [cert2, cert1], remember: true, expectSecondPrompt: false, expectPersisted: true}],
            ['configured server without remember enabled', {firstUrl: 'https://configured.example.com/', server: configuredServer, secondUrl: 'https://configured.example.com/api/v4/users', firstList: [cert1], secondList: [cert1], remember: false, expectSecondPrompt: true, expectPersisted: false}],
            ['configured server matched via host:443 and full URL', {firstUrl: 'configured.example.com:443', server: configuredServer, secondUrl: 'https://configured.example.com:443/api', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: false, expectPersisted: true}],
            ['configured server matched via uppercase host and wss scheme', {firstUrl: 'HTTPS://CONFIGURED.EXAMPLE.COM', server: configuredServer, secondUrl: 'wss://CONFIGURED.EXAMPLE.COM/api/v4/websocket', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: false, expectPersisted: true}],
            ['configured IPv6 server matched via [::1]:443', {firstUrl: '[::1]:443', server: {id: 'server-ipv6', url: new URL('https://[::1]/')}, secondUrl: 'https://[::1]/api', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: false, expectPersisted: true}],
            ['configured non-default port server matches same port', {firstUrl: 'configured.example.com:8443', server: {id: 'server-port', url: new URL('https://configured.example.com:8443/')}, secondUrl: 'https://configured.example.com:8443/api', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: false, expectPersisted: true}],
            ['configured non-default port server rejects default port', {firstUrl: 'configured.example.com:8443', server: {id: 'server-port', url: new URL('https://configured.example.com:8443/')}, secondUrl: 'configured.example.com:443', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['configured https server rejects http scheme', {firstUrl: 'https://configured.example.com/', server: configuredServer, secondUrl: 'http://configured.example.com/', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['configured https server rejects ws scheme', {firstUrl: 'https://configured.example.com/', server: configuredServer, secondUrl: 'ws://configured.example.com/', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['configured server rejects non-HTTP/WS scheme', {firstUrl: 'https://configured.example.com/', server: configuredServer, secondUrl: 'file:///configured.example.com/', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['configured server rejects URL with credentials', {firstUrl: 'https://configured.example.com/', server: configuredServer, secondUrl: 'https://user:pass@configured.example.com/', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['configured server rejects scheme-less URL with userinfo', {firstUrl: 'https://configured.example.com/', server: configuredServer, secondUrl: 'user:pass@configured.example.com:443', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['configured server rejects invalid port', {firstUrl: 'https://configured.example.com/', server: configuredServer, secondUrl: 'configured.example.com:99999', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['configured server rejects host suffix match', {firstUrl: 'https://configured.example.com/', server: configuredServer, secondUrl: 'https://configured.example.com.other.example/', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['configured subpath server matches nested path', {firstUrl: 'https://configured.example.com/mm', server: {id: 'server-sub', url: new URL('https://configured.example.com/mm')}, secondUrl: 'https://configured.example.com/mm/api/v4/users', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: false, expectPersisted: true}],
            ['configured subpath server rejects sibling path', {firstUrl: 'https://configured.example.com/mm', server: {id: 'server-sub', url: new URL('https://configured.example.com/mm')}, secondUrl: 'https://configured.example.com/other', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['configured subpath server rejects prefix-colliding path', {firstUrl: 'https://configured.example.com/mm', server: {id: 'server-sub', url: new URL('https://configured.example.com/mm')}, secondUrl: 'https://configured.example.com/mm-other', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['configured subpath server rejects bare host:port', {firstUrl: 'https://configured.example.com/mm', server: {id: 'server-sub', url: new URL('https://configured.example.com/mm')}, secondUrl: 'configured.example.com:443', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['configured subpath server rejects scheme-less path', {firstUrl: 'https://configured.example.com/mm', server: {id: 'server-sub', url: new URL('https://configured.example.com/mm')}, secondUrl: 'configured.example.com/mm', firstList: [cert1], secondList: [cert1], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['remembered certificate absent from next candidate list', {firstUrl: 'https://configured.example.com/', server: configuredServer, secondUrl: 'https://configured.example.com/', firstList: [cert1], secondList: [cert2], remember: true, expectSecondPrompt: true, expectPersisted: true}],
            ['certificate without fingerprint or data is not remembered', {firstUrl: 'https://configured.example.com/', server: configuredServer, secondUrl: 'https://configured.example.com/', firstList: [{fingerprint: '', data: ''}], secondList: [{fingerprint: '', data: ''}], remember: true, expectSecondPrompt: true, expectPersisted: false}],
        ])('should handle client certificate selection and remembering (%s)', async (_, {
            firstUrl,
            server,
            viewServerId,
            firstList = [cert1],
            modalResult,
            rejectModal,
            noMainWindow,
            expectCanRemember,
            expectedCallbackCert,
            assertSameReference,
            remember,
            secondUrl,
            secondList,
            expectSecondPrompt,
            expectPersisted,
        }) => {
            const manager = new PreAuthManager();
            if (noMainWindow) {
                MainWindow.get.mockReturnValueOnce(null);
            }
            const resolvedViewServerId = secondUrl ? (server?.id ?? 'server-1') : viewServerId;
            ServerManager.lookupServerByURL.mockImplementation((inputUrl, ignoreScheme = false, allowWebSocketProtocol = false) => {
                if (!server) {
                    return undefined;
                }
                const parsed = parseURL(inputUrl);
                if (!parsed) {
                    return undefined;
                }
                return isInternalURL(parsed, server.url, ignoreScheme, allowWebSocketProtocol) &&
                    getFormattedPathName(parsed.pathname).startsWith(getFormattedPathName(server.url.pathname)) ? server : undefined;
            });
            ServerManager.getServer.mockImplementation((id) => (server && id === server.id ? server : undefined));
            WebContentsManager.getViewByWebContentsId.mockReturnValue(resolvedViewServerId ? {serverId: resolvedViewServerId} : undefined);

            const firstModalResult = modalResult === undefined ? {cert: firstList[0], remember} : modalResult;
            ModalManager.addModal.mockImplementationOnce(() => (
                rejectModal ? Promise.reject(new Error('cancelled')) : Promise.resolve(firstModalResult)
            ));

            const firstEvent = {preventDefault: jest.fn()};
            const firstCallback = jest.fn();
            manager.handleClientCert(firstEvent, {id: 1}, firstUrl, firstList, firstCallback);

            expect(firstEvent.preventDefault).toHaveBeenCalledTimes(1);
            if (noMainWindow) {
                expect(ModalManager.addModal).not.toHaveBeenCalled();
                expect(firstCallback).not.toHaveBeenCalled();
                return;
            }

            if (expectCanRemember !== undefined) {
                expect(ModalManager.addModal).toHaveBeenCalledWith(
                    `certificateModal-${firstUrl}`,
                    expect.any(String),
                    expect.any(String),
                    expect.objectContaining({url: firstUrl, list: firstList, canRemember: expectCanRemember}),
                    expect.any(Object),
                    false,
                    resolvedViewServerId,
                );
            }

            await new Promise((resolve) => setTimeout(resolve, 0));

            if (expectPersisted) {
                expect(secureStorage.setSecret).toHaveBeenCalledWith(server.url.toString(), 'client-cert', expect.any(String));
            } else {
                expect(secureStorage.setSecret).not.toHaveBeenCalled();
            }

            if (!secondUrl) {
                if (rejectModal || expectedCallbackCert === undefined) {
                    expect(firstCallback).toHaveBeenCalledTimes(1);
                    expect(firstCallback.mock.calls[0][0]).toBeUndefined();
                } else if (assertSameReference) {
                    expect(firstCallback).toHaveBeenCalledTimes(1);
                    expect(firstCallback.mock.calls[0][0]).toBe(expectedCallbackCert);
                } else {
                    expect(firstCallback).toHaveBeenCalledWith(expectedCallbackCert);
                }
                return;
            }

            const secondEvent = {preventDefault: jest.fn()};
            const secondCallback = jest.fn();
            ModalManager.addModal.mockImplementationOnce(() => Promise.resolve({cert: secondList[0]}));
            manager.handleClientCert(secondEvent, {id: 1}, secondUrl, secondList, secondCallback);
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(secondEvent.preventDefault).toHaveBeenCalledTimes(1);
            if (expectSecondPrompt) {
                expect(ModalManager.addModal).toHaveBeenCalledTimes(2);
                if (secondList[0].fingerprint || secondList[0].data) {
                    expect(secondCallback).toHaveBeenCalledWith(secondList[0]);
                }
            } else {
                expect(ModalManager.addModal).toHaveBeenCalledTimes(1);
                expect(secondCallback).toHaveBeenCalledWith(cert1);
            }
        });

        it.each([
            ['server removal'],
            ['server removal when tracked URL differs from current server URL'],
            ['server URL change after remembering'],
            ['server URL change before startup load completes'],
            ['clearClientCertForServer'],
            ['clearAllClientCerts including unloaded persisted keys'],
            ['startup load via loadPreAuthSecretForServer'],
            ['server removal while certificate modal is open'],
            ['server URL change while certificate modal is open'],
            ['removing another server while certificate modal is open'],
        ])('should manage remembered certificate persistence and invalidation (%s)', async (scenario) => {
            const listeners = {};
            ServerManager.on.mockImplementation((eventName, handler) => {
                listeners[eventName] = handler;
            });
            const manager = new PreAuthManager();
            const server = {
                id: 'server-1',
                url: new URL('https://configured.example.com/'),
            };
            ServerManager.lookupServerByURL.mockImplementation(() => server);
            ServerManager.getServer.mockImplementation((id) => (id === server.id ? server : undefined));
            ServerManager.getAllServers.mockReturnValue([server]);

            const rememberCert = async () => {
                ModalManager.addModal.mockImplementationOnce(() => Promise.resolve({cert: cert1, remember: true}));
                manager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, server.url.toString(), [cert1], jest.fn());
                await new Promise((resolve) => setTimeout(resolve, 0));
            };

            if (scenario === 'server removal') {
                await rememberCert();
                listeners['server-removed'](server);
                expect(secureStorage.deleteSecret).toHaveBeenCalledWith(server.url.toString(), 'client-cert');

                ModalManager.addModal.mockImplementationOnce(() => Promise.resolve({cert: cert1}));
                manager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, server.url.toString(), [cert1], jest.fn());
                expect(ModalManager.addModal).toHaveBeenCalledTimes(2);
            } else if (scenario === 'server removal when tracked URL differs from current server URL') {
                await manager.loadPreAuthSecretForServer(server.id);
                server.url = new URL('https://mutated.example.com/');
                listeners['server-removed'](server);
                expect(secureStorage.deleteSecret).toHaveBeenCalledWith('https://mutated.example.com/', 'client-cert');
                expect(secureStorage.deleteSecret).toHaveBeenCalledWith('https://configured.example.com/', 'client-cert');
            } else if (scenario === 'server URL change after remembering') {
                await rememberCert();
                server.url = new URL('https://renamed.example.com/');
                listeners['server-url-changed'](server.id);
                expect(secureStorage.deleteSecret).toHaveBeenCalledWith('https://configured.example.com/', 'client-cert');
                expect(secureStorage.deleteSecret).not.toHaveBeenCalledWith('https://renamed.example.com/', 'client-cert');

                server.url = new URL('https://third.example.com/');
                listeners['server-url-changed'](server.id);
                expect(secureStorage.deleteSecret).toHaveBeenCalledWith('https://renamed.example.com/', 'client-cert');

                ModalManager.addModal.mockImplementationOnce(() => Promise.resolve({cert: cert1}));
                manager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, server.url.toString(), [cert1], jest.fn());
                expect(ModalManager.addModal).toHaveBeenCalledTimes(2);

                server.url = new URL('https://configured.example.com/');
                ModalManager.addModal.mockImplementationOnce(() => Promise.resolve({cert: cert1}));
                manager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, server.url.toString(), [cert1], jest.fn());
                expect(ModalManager.addModal).toHaveBeenCalledTimes(3);
            } else if (scenario === 'server URL change before startup load completes') {
                let resolveClientCert;
                secureStorage.getSecret.mockImplementation((_, key) => {
                    if (key === 'client-cert') {
                        return new Promise((resolve) => {
                            resolveClientCert = resolve;
                        });
                    }
                    return Promise.resolve(null);
                });

                const loadPromise = manager.loadPreAuthSecretForServer(server.id);
                await new Promise((resolve) => setTimeout(resolve, 0));

                server.url = new URL('https://renamed.example.com/');
                listeners['server-url-changed'](server.id);
                resolveClientCert('fp:sha256/cert1');
                await loadPromise;

                expect(secureStorage.deleteSecret).toHaveBeenCalledWith('https://configured.example.com/', 'client-cert');
                ModalManager.addModal.mockImplementationOnce(() => Promise.resolve({cert: cert1}));
                manager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, server.url.toString(), [cert1], jest.fn());
                expect(ModalManager.addModal).toHaveBeenCalledTimes(1);
            } else if (scenario === 'clearClientCertForServer') {
                await rememberCert();
                await manager.clearClientCertForServer(server);
                expect(secureStorage.deleteSecret).toHaveBeenCalledWith(server.url.toString(), 'client-cert');

                ModalManager.addModal.mockImplementationOnce(() => Promise.resolve({cert: cert1}));
                manager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, server.url.toString(), [cert1], jest.fn());
                expect(ModalManager.addModal).toHaveBeenCalledTimes(2);
            } else if (scenario === 'clearAllClientCerts including unloaded persisted keys') {
                await rememberCert();
                secureStorage.getAllSecretKeys.mockResolvedValue([
                    'https://configured.example.com/:client-cert',
                    'https://unloaded.example.com/:client-cert',
                    'https://configured.example.com/:preauth',
                ]);

                await manager.clearAllClientCerts();
                expect(secureStorage.deleteSecret).toHaveBeenCalledWith('https://configured.example.com/', 'client-cert');
                expect(secureStorage.deleteSecret).toHaveBeenCalledWith('https://unloaded.example.com/', 'client-cert');
                expect(secureStorage.deleteSecret).not.toHaveBeenCalledWith('https://configured.example.com/', 'preauth');

                secureStorage.deleteSecret.mockClear();
                server.url = new URL('https://renamed.example.com/');
                listeners['server-url-changed'](server.id);
                expect(secureStorage.deleteSecret).not.toHaveBeenCalledWith('https://configured.example.com/', 'client-cert');

                ModalManager.addModal.mockImplementationOnce(() => Promise.resolve({cert: cert1}));
                manager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, server.url.toString(), [cert1], jest.fn());
                expect(ModalManager.addModal).toHaveBeenCalledTimes(2);
            } else if (scenario === 'startup load via loadPreAuthSecretForServer') {
                await rememberCert();
                const persistedCertId = secureStorage.setSecret.mock.calls[0][2];
                const restartedManager = new PreAuthManager();
                secureStorage.getSecret.mockImplementation((_, key) => Promise.resolve(key === 'client-cert' ? persistedCertId : null));

                await restartedManager.loadPreAuthSecretForServer(server.id);

                const callback = jest.fn();
                restartedManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, server.url.toString(), [cert2, cert1], callback);
                expect(ModalManager.addModal).toHaveBeenCalledTimes(1);
                expect(callback).toHaveBeenCalledWith(cert1);
            } else if (scenario === 'server removal while certificate modal is open') {
                let resolveModal;
                ModalManager.addModal.mockImplementationOnce(() => new Promise((resolve) => {
                    resolveModal = resolve;
                }));
                manager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, server.url.toString(), [cert1], jest.fn());

                ServerManager.getServer.mockImplementation(() => undefined);
                listeners['server-removed'](server);
                resolveModal({cert: cert1, remember: true});
                await new Promise((resolve) => setTimeout(resolve, 0));

                expect(secureStorage.setSecret).not.toHaveBeenCalled();
            } else if (scenario === 'server URL change while certificate modal is open') {
                let resolveModal;
                ModalManager.addModal.mockImplementationOnce(() => new Promise((resolve) => {
                    resolveModal = resolve;
                }));
                manager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, server.url.toString(), [cert1], jest.fn());

                server.url = new URL('https://renamed.example.com/');
                listeners['server-url-changed'](server.id);
                resolveModal({cert: cert1, remember: true});
                await new Promise((resolve) => setTimeout(resolve, 0));

                expect(secureStorage.setSecret).not.toHaveBeenCalled();
            } else if (scenario === 'removing another server while certificate modal is open') {
                const otherServer = {
                    id: 'server-2',
                    url: new URL('https://other.example.com/'),
                };
                let resolveModal;
                ModalManager.addModal.mockImplementationOnce(() => new Promise((resolve) => {
                    resolveModal = resolve;
                }));
                manager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, server.url.toString(), [cert1], jest.fn());

                listeners['server-removed'](otherServer);
                resolveModal({cert: cert1, remember: true});
                await new Promise((resolve) => setTimeout(resolve, 0));

                expect(secureStorage.setSecret).toHaveBeenCalledWith(server.url.toString(), 'client-cert', expect.any(String));

                const callback = jest.fn();
                manager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, server.url.toString(), [cert1], callback);
                expect(ModalManager.addModal).toHaveBeenCalledTimes(1);
                expect(callback).toHaveBeenCalledWith(cert1);
            }
        });

        it('should pop modal on two certificates', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://someurl.com/')});
            const callback = jest.fn();
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'http://someurl.com/', [{}, {}], callback);
            expect(ModalManager.addModal).toBeCalled();
        });

        it('should scope the modal to the server of the requesting view', () => {
            WebContentsManager.getViewByWebContentsId.mockReturnValueOnce({serverId: 'server-1'});
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'http://someurl.com/', [{}, {}], jest.fn());
            expect(ModalManager.addModal).toBeCalledWith(
                'certificateModal-http://someurl.com/',
                expect.any(String),
                expect.any(String),
                expect.any(Object),
                expect.any(Object),
                false,
                'server-1',
            );
        });

        it('should not pop modal when no main window exists', () => {
            MainWindow.get.mockImplementationOnce(() => null);
            const callback = jest.fn();
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'http://anormalurl.com/', [{data: 'test 1'}, {data: 'test 2'}, {data: 'test 3'}], callback);
            expect(ModalManager.addModal).not.toBeCalled();
            expect(callback).not.toBeCalled();
        });

        it('should return the chosen certificate when modal resolves', async () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://anormalurl.com/')});
            const callback = jest.fn();
            const promise = Promise.resolve({cert: {data: 'test 2'}});
            ModalManager.addModal.mockImplementationOnce(() => promise);
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'http://anormalurl.com/', [{data: 'test 1'}, {data: 'test 2'}, {data: 'test 3'}], callback);
            await promise;
            expect(callback).toBeCalledWith({data: 'test 2'});
        });

        it('should call with no cert when modal rejects', async () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://anormalurl.com/')});
            const callback = jest.fn();
            const error = new Error('oops');
            ModalManager.addModal.mockImplementationOnce(() => Promise.reject(error));
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'http://anormalurl.com/', [{data: 'test 1'}, {data: 'test 2'}, {data: 'test 3'}], callback);

            // Wait for the promise to resolve/reject
            await new Promise((resolve) => setTimeout(resolve, 0));
            expect(callback).toBeCalledWith();
        });

        it('should handle domain:443 format URLs for certificate selection', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('https://trustedurl.com')});
            const callback = jest.fn();
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'trustedurl.com:443', [{}, {}], callback);
            expect(ModalManager.addModal).toBeCalled();
        });

        it('should handle domain:80 format URLs for certificate selection', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://trustedurl.com')});
            const callback = jest.fn();
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'trustedurl.com:80', [{}, {}], callback);
            expect(ModalManager.addModal).toBeCalled();
        });

        it('should handle other port numbers with https', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('https://trustedurl.com:8080')});
            const callback = jest.fn();
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'trustedurl.com:8080', [{}, {}], callback);
            expect(ModalManager.addModal).toBeCalled();
        });
    });

    describe('handlePreAuthSecret', () => {
        const preAuthManager = new PreAuthManager();

        it('should not pop modal on untrusted URL', () => {
            ServerManager.lookupServerByURL.mockReturnValue(undefined);
            const callback = jest.fn();
            preAuthManager.handlePreAuthSecret('http://untrustedurl.com/', 'test-view', callback);
            expect(ModalManager.addModal).not.toBeCalled();
            expect(callback).not.toBeCalled();
        });

        it('should pop modal on trusted URL', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://trustedurl.com/')});
            const callback = jest.fn();
            preAuthManager.handlePreAuthSecret('http://trustedurl.com/', 'test-view', callback);
            expect(ModalManager.addModal).toBeCalledWith(
                'preAuthModal-http://trustedurl.com/',
                expect.any(String),
                expect.any(String),
                expect.any(Object),
                expect.any(Object),
                false,
                'test-view',
            );
        });

        it('should not pop modal when no main window exists', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://trustedurl.com/')});
            MainWindow.get.mockImplementationOnce(() => null);
            const callback = jest.fn();
            preAuthManager.handlePreAuthSecret('http://trustedurl.com/', 'test-view', callback);
            expect(ModalManager.addModal).not.toBeCalled();
            expect(callback).not.toBeCalled();
        });

        it('should return secret when modal resolves', async () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://trustedurl.com/')});
            const callback = jest.fn();
            const promise = Promise.resolve('secret123');
            ModalManager.addModal.mockImplementationOnce(() => promise);
            preAuthManager.handlePreAuthSecret('http://trustedurl.com/', 'test-view', callback);
            await promise;
            expect(callback).toBeCalledWith('secret123');
        });

        it('should call with no secret when modal rejects', async () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://trustedurl.com/')});
            const callback = jest.fn();
            const error = new Error('oops');
            ModalManager.addModal.mockImplementationOnce(() => Promise.reject(error));
            preAuthManager.handlePreAuthSecret('http://trustedurl.com/', 'test-view', callback);

            // Wait for the promise to resolve/reject
            await new Promise((resolve) => setTimeout(resolve, 0));
            expect(callback).toBeCalledWith();
        });
    });

    describe('handleBasicAuth', () => {
        const preAuthManager = new PreAuthManager();

        beforeEach(() => {
            MainWindow.get.mockImplementation(() => ({}));
        });

        it('should not pop any modal on a missing server', () => {
            ServerManager.lookupServerByURL.mockReturnValue(undefined);
            const callback = jest.fn();
            preAuthManager.handleBasicAuth({preventDefault: jest.fn()}, {id: 0}, {url: 'http://badurl.com/'}, {isProxy: false, host: 'badurl'}, callback);
            expect(ModalManager.addModal).not.toBeCalled();
            expect(callback).not.toBeCalled();
        });

        it('should popLoginModal when isTrustedURL', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://trustedurl.com/')});
            const callback = jest.fn();
            preAuthManager.handleBasicAuth({preventDefault: jest.fn()}, {id: 1}, {url: 'http://trustedurl.com/'}, {isProxy: false, host: 'trustedurl'}, callback);
            expect(ModalManager.addModal).toBeCalled();
        });

        it('should not pop modal when no main window exists', () => {
            MainWindow.get.mockImplementation(() => null);
            const callback = jest.fn();
            preAuthManager.handleBasicAuth({preventDefault: jest.fn()}, {id: 1}, {url: 'http://trustedurl.com'}, {
                isProxy: false,
                host: 'anormalurl',
            }, callback);
            expect(ModalManager.addModal).not.toBeCalled();
            expect(callback).not.toBeCalled();
        });

        it('should call with prefix based on proxy setting', () => {
            const callback = jest.fn();

            // Test proxy case
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://trustedurl.com/')});
            preAuthManager.handleBasicAuth({preventDefault: jest.fn()}, {id: 1}, {url: 'http://trustedurl.com/'},
                {
                    isProxy: true,
                    host: 'anormalurl',
                }, callback);
            expect(ModalManager.addModal).toBeCalledWith(
                'proxyLoginModal-anormalurl',
                expect.any(String),
                expect.any(String),
                expect.any(Object),
                expect.any(Object),
                false,
                undefined,
            );

            // Reset the mock and test non-proxy case
            ModalManager.addModal.mockClear();
            ServerManager.getServer.mockReturnValue({id: 'test-view', url: new URL('http://trustedurl.com/')});
            preAuthManager.handleBasicAuth({preventDefault: jest.fn()}, {id: 1}, {url: 'http://trustedurl.com/'},
                {
                    isProxy: false,
                    host: 'anormalurl',
                }, callback);
            expect(ModalManager.addModal).toBeCalledWith(
                'loginModal-http://trustedurl.com/',
                expect.any(String),
                expect.any(String),
                expect.any(Object),
                expect.any(Object),
                false,
                'test-view',
            );
        });

        it('should scope the modal to the server of the requesting view', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'url-server', url: new URL('http://trustedurl.com/')});
            ServerManager.getServer.mockReturnValue({id: 'view-server', url: new URL('http://viewserver.com/')});
            WebContentsManager.getViewByWebContentsId.mockReturnValueOnce({serverId: 'view-server'});
            preAuthManager.handleBasicAuth({preventDefault: jest.fn()}, {id: 1}, {url: 'http://trustedurl.com/some/path'}, {isProxy: false, host: 'trustedurl'}, jest.fn());
            expect(ModalManager.addModal).toBeCalledWith(
                'loginModal-http://viewserver.com/',
                expect.any(String),
                expect.any(String),
                expect.any(Object),
                expect.any(Object),
                false,
                'view-server',
            );
        });

        it('should scope the modal to the server of the request URL when there is no view', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'url-server', url: new URL('http://trustedurl.com/')});
            ServerManager.getServer.mockReturnValue({id: 'url-server', url: new URL('http://trustedurl.com/')});
            WebContentsManager.getViewByWebContentsId.mockReturnValueOnce(undefined);
            preAuthManager.handleBasicAuth({preventDefault: jest.fn()}, {id: 1}, {url: 'http://trustedurl.com/some/path'}, {isProxy: false, host: 'trustedurl'}, jest.fn());
            expect(ModalManager.addModal).toBeCalledWith(
                'loginModal-http://trustedurl.com/',
                expect.any(String),
                expect.any(String),
                expect.any(Object),
                expect.any(Object),
                false,
                'url-server',
            );
        });

        it('should return login credentials when modal resolves', async () => {
            ServerManager.lookupServerByURL.mockImplementation((parsedURL) => {
                if (parsedURL && parsedURL.toString() === 'http://trustedurl.com/') {
                    return {id: 'test-view', url: new URL('http://trustedurl.com/')};
                }
                return undefined;
            });
            const callback = jest.fn();
            const promise = Promise.resolve({username: 'test', password: 'password'});
            ModalManager.addModal.mockImplementationOnce(() => promise);
            preAuthManager.handleBasicAuth({preventDefault: jest.fn()}, {id: 1}, {url: 'http://trustedurl.com/'},
                {
                    isProxy: true,
                    host: 'differenthost',
                }, callback);
            await promise;
            expect(callback).toBeCalledWith('test', 'password');
        });

        it('should cancel the login event when modal rejects', async () => {
            ServerManager.lookupServerByURL.mockImplementation((parsedURL) => {
                if (parsedURL && parsedURL.toString() === 'http://differenturl.com/') {
                    return {id: 'test-view', url: new URL('http://differenturl.com/')};
                }
                return undefined;
            });
            const callback = jest.fn();
            const error = new Error('oops');
            const promise = Promise.reject(error);
            ModalManager.addModal.mockImplementationOnce(() => promise);
            preAuthManager.handleBasicAuth({preventDefault: jest.fn()}, {id: 1}, {url: 'http://differenturl.com/'},
                {
                    isProxy: false,
                    host: 'anormalurl',
                }, callback);

            // Wait for the promise to resolve/reject
            await expect(promise).rejects.toThrow(error);
            expect(callback).toBeCalledWith();
        });
    });

    describe('injectPreAuthSecret', () => {
        const preAuthManager = new PreAuthManager();

        beforeEach(() => {
            ServerManager.lookupServerByURL.mockReset();
        });

        it('should inject the secret header when the server has a secret and the header is absent', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'server-1', preAuthSecret: 'secret123'});
            const result = preAuthManager.injectPreAuthSecret({url: 'http://trustedurl.com/', requestHeaders: {}});
            expect(result).toEqual({'X-Mattermost-Preauth-Secret': 'secret123'});
        });

        it('should not inject the secret header when it is already present', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'server-1', preAuthSecret: 'secret123'});
            const result = preAuthManager.injectPreAuthSecret({url: 'http://trustedurl.com/', requestHeaders: {'X-Mattermost-Preauth-Secret': 'existing'}});
            expect(result).toEqual({});
        });

        it('should not inject the secret header when no server is found', () => {
            ServerManager.lookupServerByURL.mockReturnValue(undefined);
            const result = preAuthManager.injectPreAuthSecret({url: 'http://unknown.com/', requestHeaders: {}});
            expect(result).toEqual({});
        });

        it('should not inject the secret header when the server has no secret', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'server-1'});
            const result = preAuthManager.injectPreAuthSecret({url: 'http://trustedurl.com/', requestHeaders: {}});
            expect(result).toEqual({});
        });
    });

    describe('preAuthHeaderOnHeadersReceivedHander', () => {
        const preAuthManager = new PreAuthManager();

        beforeEach(() => {
            MainWindow.get.mockImplementation(() => ({}));
            ServerManager.lookupServerByURL.mockClear();
            ServerManager.updatePreAuthSecret.mockClear();
            ModalManager.addModal.mockClear();
            secureStorage.setSecret.mockClear();
        });

        it('should return false when no response headers', () => {
            const callback = jest.fn();
            const result = preAuthManager.preAuthHeaderOnHeadersReceivedHander(
                {url: 'http://test.com', responseHeaders: null},
                callback,
            );
            expect(result).toBe(false);
            expect(callback).not.toBeCalled();
        });

        it('should return false when no response headers (undefined)', () => {
            const callback = jest.fn();
            const result = preAuthManager.preAuthHeaderOnHeadersReceivedHander(
                {url: 'http://test.com'},
                callback,
            );
            expect(result).toBe(false);
            expect(callback).not.toBeCalled();
        });

        it('should return false when no x-reject-reason header', () => {
            const callback = jest.fn();
            const result = preAuthManager.preAuthHeaderOnHeadersReceivedHander(
                {
                    url: 'http://test.com',
                    responseHeaders: {
                        'content-type': ['text/html'],
                        'cache-control': ['no-cache'],
                    },
                },
                callback,
            );
            expect(result).toBe(false);
            expect(callback).not.toBeCalled();
        });

        it('should return false when x-reject-reason header does not contain pre-auth', () => {
            const callback = jest.fn();
            const result = preAuthManager.preAuthHeaderOnHeadersReceivedHander(
                {
                    url: 'http://test.com',
                    responseHeaders: {
                        'x-reject-reason': ['invalid-credentials'],
                    },
                },
                callback,
            );
            expect(result).toBe(false);
            expect(callback).not.toBeCalled();
        });

        it('should return false when server is not found', () => {
            ServerManager.lookupServerByURL.mockReturnValue(undefined);
            const callback = jest.fn();
            const result = preAuthManager.preAuthHeaderOnHeadersReceivedHander(
                {
                    url: 'http://untrusted.com',
                    responseHeaders: {
                        'x-reject-reason': ['pre-auth'],
                    },
                },
                callback,
            );
            expect(result).toBe(false);
            expect(callback).not.toBeCalled();
        });

        it('should handle pre-auth header with case insensitive matching', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-server', url: new URL('http://trusted.com')});
            const callback = jest.fn();
            const result = preAuthManager.preAuthHeaderOnHeadersReceivedHander(
                {
                    url: 'http://trusted.com',
                    responseHeaders: {
                        'X-REJECT-REASON': ['pre-auth'], // uppercase header name
                    },
                },
                callback,
            );
            expect(result).toBe(true);
            expect(ModalManager.addModal).toBeCalled();
        });

        it('should handle pre-auth header with mixed case', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-server', url: new URL('http://trusted.com')});
            const callback = jest.fn();
            const result = preAuthManager.preAuthHeaderOnHeadersReceivedHander(
                {
                    url: 'http://trusted.com',
                    responseHeaders: {
                        'X-Reject-Reason': ['pre-auth'], // mixed case header name
                    },
                },
                callback,
            );
            expect(result).toBe(true);
            expect(ModalManager.addModal).toBeCalled();
        });

        it('should handle pre-auth header with pre-auth as exact value', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-server', url: new URL('http://trusted.com')});
            const callback = jest.fn();
            const result = preAuthManager.preAuthHeaderOnHeadersReceivedHander(
                {
                    url: 'http://trusted.com',
                    responseHeaders: {
                        'x-reject-reason': ['pre-auth'],
                    },
                },
                callback,
            );
            expect(result).toBe(true);
            expect(ModalManager.addModal).toBeCalled();
        });

        it('should call handlePreAuthSecret when server is found and header contains pre-auth', () => {
            const mockServer = {id: 'test-server', url: new URL('http://trusted.com')};
            ServerManager.lookupServerByURL.mockReturnValue(mockServer);
            const callback = jest.fn();

            const result = preAuthManager.preAuthHeaderOnHeadersReceivedHander(
                {
                    url: 'http://trusted.com',
                    responseHeaders: {
                        'x-reject-reason': ['pre-auth'],
                    },
                },
                callback,
            );

            expect(result).toBe(true);
            expect(ServerManager.lookupServerByURL).toBeCalledWith('http://trusted.com', false, true);
            expect(ModalManager.addModal).toBeCalled();
        });

        it('should call callback with cancel: true when secret is provided', async () => {
            const mockServer = {id: 'test-server', url: new URL('http://trusted.com')};
            ServerManager.lookupServerByURL.mockReturnValue(mockServer);
            const callback = jest.fn();

            const promise = Promise.resolve('secret123');
            ModalManager.addModal.mockImplementationOnce(() => promise);

            preAuthManager.preAuthHeaderOnHeadersReceivedHander(
                {
                    url: 'http://trusted.com',
                    responseHeaders: {
                        'x-reject-reason': ['pre-auth'],
                    },
                },
                callback,
            );

            // Wait for the async operation to complete
            await new Promise((resolve) => setTimeout(resolve, 0));
            await promise;

            expect(callback).toBeCalledWith({cancel: true});
            expect(ServerManager.updatePreAuthSecret).toBeCalledWith('test-server', 'secret123');
            expect(secureStorage.setSecret).toBeCalledWith('http://trusted.com/', 'preauth', 'secret123');
        });

        it('should call callback with responseHeaders when no secret is provided', async () => {
            const mockServer = {id: 'test-server', url: new URL('http://trusted.com')};
            ServerManager.lookupServerByURL.mockReturnValue(mockServer);
            const callback = jest.fn();

            const promise = Promise.resolve('');
            ModalManager.addModal.mockImplementationOnce(() => promise);

            const responseHeaders = {
                'x-reject-reason': ['pre-auth'],
            };

            preAuthManager.preAuthHeaderOnHeadersReceivedHander(
                {
                    url: 'http://trusted.com',
                    responseHeaders,
                },
                callback,
            );

            await promise;
            expect(callback).toBeCalledWith({responseHeaders});
        });

        it('should call callback with responseHeaders when modal rejects', async () => {
            const mockServer = {id: 'test-server', url: new URL('http://trusted.com')};
            ServerManager.lookupServerByURL.mockReturnValue(mockServer);
            const callback = jest.fn();

            const error = new Error('Modal error');
            const promise = Promise.reject(error);
            ModalManager.addModal.mockImplementationOnce(() => promise);

            const responseHeaders = {
                'x-reject-reason': ['pre-auth'],
            };

            preAuthManager.preAuthHeaderOnHeadersReceivedHander(
                {
                    url: 'http://trusted.com',
                    responseHeaders,
                },
                callback,
            );

            // Wait for the promise to resolve/reject
            await new Promise((resolve) => setTimeout(resolve, 0));
            expect(callback).toBeCalledWith({responseHeaders});
        });
    });
});
