// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {WebContents} from 'electron';

import type {MattermostServer} from 'common/servers/MattermostServer';
import ServerManager from 'common/servers/serverManager';

import localNetworkAccessManager, {LocalNetworkAccessManager} from './localNetworkAccess';

jest.mock('common/servers/serverManager', () => ({
    getAllServers: jest.fn(),
}));

const MAX_URL_LENGTH = 8192;

const localTargets = [
    'http://localhost',
    'http://app.localhost:3000',
    'http://127.0.0.1:8000',
    'http://10.0.0.5',
    'http://192.168.1.1',
    'http://172.16.0.1',
    'http://169.254.169.254',
    'http://[::1]:8080',
    'ws://127.0.0.1:7777',
];

const oversizedOrNullSuffixes = [
    ['an oversized query string', `/?q=${'x'.repeat(MAX_URL_LENGTH)}`],
    ['an oversized fragment', `/#${'x'.repeat(MAX_URL_LENGTH)}`],
    ['an encoded NULL in the query string', '/?x=%00'],
    ['an encoded NULL in the path', '/a%00b'],
    ['an encoded NULL in the fragment', '/#%00'],
    ['a raw NULL in the query string', '/?x=\0'],
];

describe('main/security/localNetworkAccess', () => {
    const emptyLookup = jest.fn().mockResolvedValue([]);
    const mockServerManager = jest.mocked(ServerManager);

    beforeEach(() => {
        emptyLookup.mockClear();
        localNetworkAccessManager.clear();
        mockServerManager.getAllServers.mockReturnValue([{url: new URL('http://127.0.0.1:8065')} as unknown as MattermostServer]);
    });

    describe('LocalNetworkAccessManager', () => {
        it('registers webContents and tracks monitored status', () => {
            const manager = new LocalNetworkAccessManager();
            const mockWebContents = {
                id: 10,
                isDestroyed: () => false,
            } as unknown as WebContents;

            manager.registerWebContents(mockWebContents);
            expect(manager.isMonitored(10)).toBe(true);
            expect(manager.isMonitored(20)).toBe(false);
        });

        it('does not register if webContents is already destroyed', () => {
            const manager = new LocalNetworkAccessManager();
            const mockWebContents = {
                id: 10,
                isDestroyed: () => true,
            } as unknown as WebContents;

            manager.registerWebContents(mockWebContents);
            expect(manager.isMonitored(10)).toBe(false);
        });

        it('unregisters webContents by id directly', () => {
            const manager = new LocalNetworkAccessManager();
            const mockWebContents = {
                id: 10,
                isDestroyed: () => false,
            } as unknown as WebContents;

            manager.registerWebContents(mockWebContents);
            expect(manager.isMonitored(10)).toBe(true);

            manager.unregisterWebContents(10);
            expect(manager.isMonitored(10)).toBe(false);
        });
    });

    describe('isLocalOrPrivateIPAddress', () => {
        it('detects IPv4 local and private ranges', () => {
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('127.0.0.1')).toBe(true);
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('10.0.0.1')).toBe(true);
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('172.16.0.1')).toBe(true);
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('172.31.255.255')).toBe(true);
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('192.168.1.1')).toBe(true);
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('169.254.169.254')).toBe(true);
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('8.8.8.8')).toBe(false);
        });

        it('detects IPv6 local and private ranges', () => {
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('::1')).toBe(true);
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('fc00::1')).toBe(true);
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('fd00::1')).toBe(true);
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('fec0::1')).toBe(true);
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('fe80::1')).toBe(true);
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('::ffff:127.0.0.1')).toBe(true);
            expect(localNetworkAccessManager.isLocalOrPrivateIPAddress('2606:4700:4700::1111')).toBe(false);
        });
    });

    describe('shouldBlockLocalNetworkRequest', () => {
        it('blocks local hostnames and private IP literals', async () => {
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest('http://localhost:3000', [], emptyLookup)).resolves.toBe(true);
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest('http://127.0.0.1:3000', [], emptyLookup)).resolves.toBe(true);
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest('http://192.168.1.10', [], emptyLookup)).resolves.toBe(true);
        });

        it('allows configured server origins even when they are local', async () => {
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest(
                'http://127.0.0.1:8065/api/v4/system/ping',
                [new URL('http://127.0.0.1:8065')],
                emptyLookup,
            )).resolves.toBe(false);

            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest(
                'http://localhost:8065/api/v4/system/ping',
                [new URL('http://localhost:8065/team')],
                emptyLookup,
            )).resolves.toBe(false);
        });

        it('blocks hostnames that resolve to private addresses', async () => {
            const lookup = jest.fn().mockResolvedValue([{address: '10.0.0.5'}]);
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest('http://printer.corp', [], lookup)).resolves.toBe(true);
        });

        it('allows public http targets and non-filtered protocols', async () => {
            const lookup = jest.fn().mockResolvedValue([{address: '8.8.8.8'}]);
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest('https://mattermost.com', [], lookup)).resolves.toBe(false);
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest('file:///etc/hosts', [], lookup)).resolves.toBe(false);
        });

        it('blocks WebSocket connections to local/private targets', async () => {
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest('ws://127.0.0.1:8065/websocket', [], emptyLookup)).resolves.toBe(true);
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest('wss://10.0.0.5/websocket', [], emptyLookup)).resolves.toBe(true);
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest('ws://localhost:3000', [], emptyLookup)).resolves.toBe(true);
        });

        it('allows WebSocket connections to the configured server origin', async () => {
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest(
                'ws://127.0.0.1:8065/api/v4/websocket',
                [new URL('http://127.0.0.1:8065')],
                emptyLookup,
            )).resolves.toBe(false);

            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest(
                'wss://127.0.0.1:8065/api/v4/websocket',
                [new URL('https://127.0.0.1:8065')],
                emptyLookup,
            )).resolves.toBe(false);
        });

        it('allows public WebSocket targets', async () => {
            const lookup = jest.fn().mockResolvedValue([{address: '8.8.8.8'}]);
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest('wss://realtime.example.com', [], lookup)).resolves.toBe(false);
        });

        describe.each(localTargets)('local/private target %s', (target) => {
            it.each(oversizedOrNullSuffixes)('blocks requests with %s', async (_, suffix) => {
                await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest(`${target}${suffix}`, [], emptyLookup)).resolves.toBe(true);
            });
        });

        it.each(oversizedOrNullSuffixes)('blocks hostnames resolving to private addresses with %s', async (_, suffix) => {
            const lookup = jest.fn().mockResolvedValue([{address: '10.0.0.5'}]);
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest(`http://printer.corp${suffix}`, [], lookup)).resolves.toBe(true);
        });

        it.each(oversizedOrNullSuffixes)('allows configured local server origins with %s', async (_, suffix) => {
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest(
                `http://192.168.1.10:8065/api/v4/x${suffix}`,
                [new URL('http://192.168.1.10:8065')],
                emptyLookup,
            )).resolves.toBe(false);
        });

        it.each(oversizedOrNullSuffixes)('allows public targets with %s', async (_, suffix) => {
            const lookup = jest.fn().mockResolvedValue([{address: '93.184.216.34'}]);
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest(`https://example.com${suffix}`, [], lookup)).resolves.toBe(false);
        });

        it.each([
            'http://[invalid',
            'not a url',
            'http://',
        ])('blocks unparseable URL %s', async (rawURL) => {
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest(rawURL, [], emptyLookup)).resolves.toBe(true);
        });

        it.each([
            'http://[::]:7777/',
            'ws://[::]:7777/',
            'http://[0:0:0:0:0:0:0:0]:7777/',
        ])('blocks the IPv6 unspecified address %s', async (rawURL) => {
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest(rawURL, [], emptyLookup)).resolves.toBe(true);
        });

        it.each([
            'http://localhost.:3000/',
            'http://LOCALHOST.:3000/',
            'http://app.localhost.:3000/',
            'ws://app.localhost.:7777/',
        ])('blocks trailing-dot localhost name %s even when DNS lookup fails', async (rawURL) => {
            const failingLookup = jest.fn().mockRejectedValue(Object.assign(new Error('getaddrinfo ENOTFOUND'), {code: 'ENOTFOUND'}));
            await expect(localNetworkAccessManager.shouldBlockLocalNetworkRequest(rawURL, [], failingLookup)).resolves.toBe(true);
        });
    });

    describe('shouldCancelLocalNetworkRequest', () => {
        beforeEach(() => {
            localNetworkAccessManager.registerWebContents({
                id: 1,
                isDestroyed: () => false,
            } as unknown as WebContents);
        });

        it('blocks server view requests using webContentsId', async () => {
            await expect(localNetworkAccessManager.shouldCancelLocalNetworkRequest(
                {
                    url: 'http://127.0.0.1:7777/secret',
                    webContentsId: 1,
                },
                emptyLookup,
            )).resolves.toBe(true);
        });

        it('allows configured server origins', async () => {
            await expect(localNetworkAccessManager.shouldCancelLocalNetworkRequest(
                {
                    url: 'http://127.0.0.1:8065/api/v4/system/ping',
                    webContentsId: 1,
                },
                emptyLookup,
            )).resolves.toBe(false);
        });

        it('allows requests that belong to a known non-server web contents', async () => {
            await expect(localNetworkAccessManager.shouldCancelLocalNetworkRequest(
                {
                    url: 'http://127.0.0.1:7777/secret',
                    webContentsId: 2,
                },
                emptyLookup,
            )).resolves.toBe(false);
        });

        it('blocks unowned requests to local/private targets', async () => {
            await expect(localNetworkAccessManager.shouldCancelLocalNetworkRequest(
                {
                    url: 'http://127.0.0.1:7777/secret',
                },
                emptyLookup,
            )).resolves.toBe(true);
        });

        it('allows unowned requests to the configured server origin', async () => {
            await expect(localNetworkAccessManager.shouldCancelLocalNetworkRequest(
                {
                    url: 'http://127.0.0.1:8065/api/v4/websocket',
                },
                emptyLookup,
            )).resolves.toBe(false);
        });

        it.each([
            'http://[::]:7777/secret',
            'http://app.localhost.:7777/secret',
        ])('blocks server view requests to loopback-equivalent host %s', async (url) => {
            const failingLookup = jest.fn().mockRejectedValue(Object.assign(new Error('getaddrinfo ENOTFOUND'), {code: 'ENOTFOUND'}));
            await expect(localNetworkAccessManager.shouldCancelLocalNetworkRequest(
                {
                    url,
                    webContentsId: 1,
                },
                failingLookup,
            )).resolves.toBe(true);
        });

        it('allows unowned requests to public targets', async () => {
            const lookup = jest.fn().mockResolvedValue([{address: '8.8.8.8'}]);
            await expect(localNetworkAccessManager.shouldCancelLocalNetworkRequest(
                {
                    url: 'https://mattermost.com',
                },
                lookup,
            )).resolves.toBe(false);
        });

        describe.each(localTargets)('local/private target %s', (target) => {
            it.each(oversizedOrNullSuffixes)('blocks server view requests with %s', async (_, suffix) => {
                await expect(localNetworkAccessManager.shouldCancelLocalNetworkRequest(
                    {
                        url: `${target}${suffix}`,
                        webContentsId: 1,
                    },
                    emptyLookup,
                )).resolves.toBe(true);
            });

            it.each(oversizedOrNullSuffixes)('blocks unowned requests with %s', async (_, suffix) => {
                await expect(localNetworkAccessManager.shouldCancelLocalNetworkRequest(
                    {
                        url: `${target}${suffix}`,
                    },
                    emptyLookup,
                )).resolves.toBe(true);
            });
        });

        it.each(oversizedOrNullSuffixes)('allows configured local server origins with %s', async (_, suffix) => {
            mockServerManager.getAllServers.mockReturnValue([{url: new URL('http://192.168.1.10:8065')} as unknown as MattermostServer]);
            await expect(localNetworkAccessManager.shouldCancelLocalNetworkRequest(
                {
                    url: `http://192.168.1.10:8065/api/v4/x${suffix}`,
                    webContentsId: 1,
                },
                emptyLookup,
            )).resolves.toBe(false);
        });

        it.each(oversizedOrNullSuffixes)('allows public targets with %s', async (_, suffix) => {
            const lookup = jest.fn().mockResolvedValue([{address: '93.184.216.34'}]);
            await expect(localNetworkAccessManager.shouldCancelLocalNetworkRequest(
                {
                    url: `https://example.com${suffix}`,
                    webContentsId: 1,
                },
                lookup,
            )).resolves.toBe(false);
        });
    });
});
