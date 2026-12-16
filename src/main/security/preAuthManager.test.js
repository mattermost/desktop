// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

'use strict';

import MainWindow from 'app/mainWindow/mainWindow';
import ModalManager from 'app/mainWindow/modals/modalManager';
import WebContentsManager from 'app/views/webContentsManager';
import ServerManager from 'common/servers/serverManager';
import secureStorage from 'main/secureStorage';
import {PreAuthManager} from 'main/security/preAuthManager';

jest.mock('common/utils/url', () => {
    const actualUrl = jest.requireActual('common/utils/url');
    return {
        ...actualUrl,
        parseURL: (url) => new URL(url),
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
}));

describe('main/preAuthManager', () => {
    describe('handleClientCert', () => {
        const preAuthManager = new PreAuthManager();

        it('should not pop modal on no certificates', () => {
            const callback = jest.fn();
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'http://someurl.com/', [], callback);
            expect(ModalManager.addModal).not.toHaveBeenCalled();
            expect(callback).not.toHaveBeenCalled();
        });

        it('should not pop modal on one certificate', () => {
            const callback = jest.fn();
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'http://someurl.com/', [{}], callback);
            expect(ModalManager.addModal).not.toHaveBeenCalled();
            expect(callback).not.toHaveBeenCalled();
        });

        it('should pop modal on two certificates', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://someurl.com/')});
            const callback = jest.fn();
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'http://someurl.com/', [{}, {}], callback);
            expect(ModalManager.addModal).toHaveBeenCalled();
        });

        it('should scope the modal to the server of the requesting view', () => {
            WebContentsManager.getViewByWebContentsId.mockReturnValueOnce({serverId: 'server-1'});
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'http://someurl.com/', [{}, {}], jest.fn());
            expect(ModalManager.addModal).toHaveBeenCalledWith(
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
            expect(ModalManager.addModal).not.toHaveBeenCalled();
            expect(callback).not.toHaveBeenCalled();
        });

        it('should return the chosen certificate when modal resolves', async () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://anormalurl.com/')});
            const callback = jest.fn();
            const promise = Promise.resolve({cert: {data: 'test 2'}});
            ModalManager.addModal.mockImplementationOnce(() => promise);
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'http://anormalurl.com/', [{data: 'test 1'}, {data: 'test 2'}, {data: 'test 3'}], callback);
            await promise;
            expect(callback).toHaveBeenCalledWith({data: 'test 2'});
        });

        it('should call with no cert when modal rejects', async () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://anormalurl.com/')});
            const callback = jest.fn();
            const error = new Error('oops');
            ModalManager.addModal.mockImplementationOnce(() => Promise.reject(error));
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'http://anormalurl.com/', [{data: 'test 1'}, {data: 'test 2'}, {data: 'test 3'}], callback);

            // Wait for the promise to resolve/reject
            await new Promise((resolve) => setTimeout(resolve, 0));
            expect(callback).toHaveBeenCalledWith();
        });

        it('should handle domain:443 format URLs for certificate selection', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('https://trustedurl.com')});
            const callback = jest.fn();
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'trustedurl.com:443', [{}, {}], callback);
            expect(ModalManager.addModal).toHaveBeenCalled();
        });

        it('should handle domain:80 format URLs for certificate selection', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://trustedurl.com')});
            const callback = jest.fn();
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'trustedurl.com:80', [{}, {}], callback);
            expect(ModalManager.addModal).toHaveBeenCalled();
        });

        it('should handle other port numbers with https', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('https://trustedurl.com:8080')});
            const callback = jest.fn();
            preAuthManager.handleClientCert({preventDefault: jest.fn()}, {id: 1}, 'trustedurl.com:8080', [{}, {}], callback);
            expect(ModalManager.addModal).toHaveBeenCalled();
        });
    });

    describe('handlePreAuthSecret', () => {
        const preAuthManager = new PreAuthManager();

        it('should not pop modal on untrusted URL', () => {
            ServerManager.lookupServerByURL.mockReturnValue(undefined);
            const callback = jest.fn();
            preAuthManager.handlePreAuthSecret('http://untrustedurl.com/', 'test-view', callback);
            expect(ModalManager.addModal).not.toHaveBeenCalled();
            expect(callback).not.toHaveBeenCalled();
        });

        it('should pop modal on trusted URL', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://trustedurl.com/')});
            const callback = jest.fn();
            preAuthManager.handlePreAuthSecret('http://trustedurl.com/', 'test-view', callback);
            expect(ModalManager.addModal).toHaveBeenCalledWith(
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
            expect(ModalManager.addModal).not.toHaveBeenCalled();
            expect(callback).not.toHaveBeenCalled();
        });

        it('should return secret when modal resolves', async () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://trustedurl.com/')});
            const callback = jest.fn();
            const promise = Promise.resolve('secret123');
            ModalManager.addModal.mockImplementationOnce(() => promise);
            preAuthManager.handlePreAuthSecret('http://trustedurl.com/', 'test-view', callback);
            await promise;
            expect(callback).toHaveBeenCalledWith('secret123');
        });

        it('should call with no secret when modal rejects', async () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://trustedurl.com/')});
            const callback = jest.fn();
            const error = new Error('oops');
            ModalManager.addModal.mockImplementationOnce(() => Promise.reject(error));
            preAuthManager.handlePreAuthSecret('http://trustedurl.com/', 'test-view', callback);

            // Wait for the promise to resolve/reject
            await new Promise((resolve) => setTimeout(resolve, 0));
            expect(callback).toHaveBeenCalledWith();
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
            expect(ModalManager.addModal).not.toHaveBeenCalled();
            expect(callback).not.toHaveBeenCalled();
        });

        it('should popLoginModal when isTrustedURL', () => {
            ServerManager.lookupServerByURL.mockReturnValue({id: 'test-view', url: new URL('http://trustedurl.com/')});
            const callback = jest.fn();
            preAuthManager.handleBasicAuth({preventDefault: jest.fn()}, {id: 1}, {url: 'http://trustedurl.com/'}, {isProxy: false, host: 'trustedurl'}, callback);
            expect(ModalManager.addModal).toHaveBeenCalled();
        });

        it('should not pop modal when no main window exists', () => {
            MainWindow.get.mockImplementation(() => null);
            const callback = jest.fn();
            preAuthManager.handleBasicAuth({preventDefault: jest.fn()}, {id: 1}, {url: 'http://trustedurl.com'}, {
                isProxy: false,
                host: 'anormalurl',
            }, callback);
            expect(ModalManager.addModal).not.toHaveBeenCalled();
            expect(callback).not.toHaveBeenCalled();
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
            expect(ModalManager.addModal).toHaveBeenCalledWith(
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
            expect(ModalManager.addModal).toHaveBeenCalledWith(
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
            expect(ModalManager.addModal).toHaveBeenCalledWith(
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
            expect(ModalManager.addModal).toHaveBeenCalledWith(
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
            expect(callback).toHaveBeenCalledWith('test', 'password');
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
            expect(callback).toHaveBeenCalledWith();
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
            expect(callback).not.toHaveBeenCalled();
        });

        it('should return false when no response headers (undefined)', () => {
            const callback = jest.fn();
            const result = preAuthManager.preAuthHeaderOnHeadersReceivedHander(
                {url: 'http://test.com'},
                callback,
            );
            expect(result).toBe(false);
            expect(callback).not.toHaveBeenCalled();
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
            expect(callback).not.toHaveBeenCalled();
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
            expect(callback).not.toHaveBeenCalled();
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
            expect(callback).not.toHaveBeenCalled();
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
            expect(ModalManager.addModal).toHaveBeenCalled();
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
            expect(ModalManager.addModal).toHaveBeenCalled();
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
            expect(ModalManager.addModal).toHaveBeenCalled();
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
            expect(ServerManager.lookupServerByURL).toHaveBeenCalledWith('http://trusted.com', false, true);
            expect(ModalManager.addModal).toHaveBeenCalled();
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

            expect(callback).toHaveBeenCalledWith({cancel: true});
            expect(ServerManager.updatePreAuthSecret).toHaveBeenCalledWith('test-server', 'secret123');
            expect(secureStorage.setSecret).toHaveBeenCalledWith('http://trusted.com/', 'preauth', 'secret123');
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
            expect(callback).toHaveBeenCalledWith({responseHeaders});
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
            expect(callback).toHaveBeenCalledWith({responseHeaders});
        });
    });
});
