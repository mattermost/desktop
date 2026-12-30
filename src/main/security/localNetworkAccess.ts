// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import dns from 'dns/promises';
import {BlockList, isIP} from 'net';

import type {WebContents} from 'electron';

import {FILTERED_PROTOCOLS, WEBSOCKET_PROTOCOL_EQUIVALENTS} from 'common/constants';
import ServerManager from 'common/servers/serverManager';

type LookupFunction = (hostname: string) => Promise<Array<{address: string}>>;
type LocalNetworkRequestDetails = {
    url: string;
    webContentsId?: number;
};

const defaultLookup: LookupFunction = (hostname: string) => dns.lookup(hostname, {all: true, verbatim: true});

export type LocalNetworkRequestEvaluation = {
    shouldCancel: boolean;
    allowedByTrustedOrigin?: boolean;
    serverId?: string;
    matchedOrigin?: string;
};

export class LocalNetworkAccessManager {
    private monitoredWebContents: Set<number>;
    private blockList: BlockList;

    constructor() {
        this.monitoredWebContents = new Set();
        this.blockList = new BlockList();
        this.blockList.addSubnet('0.0.0.0', 8, 'ipv4');
        this.blockList.addSubnet('10.0.0.0', 8, 'ipv4');
        this.blockList.addSubnet('127.0.0.0', 8, 'ipv4');
        this.blockList.addSubnet('169.254.0.0', 16, 'ipv4');
        this.blockList.addSubnet('172.16.0.0', 12, 'ipv4');
        this.blockList.addSubnet('192.168.0.0', 16, 'ipv4');
        this.blockList.addAddress('::', 'ipv6');
        this.blockList.addSubnet('::1', 128, 'ipv6');
        this.blockList.addSubnet('fc00::', 7, 'ipv6');
        this.blockList.addSubnet('fec0::', 10, 'ipv6');
        this.blockList.addSubnet('fe80::', 10, 'ipv6');
    }

    registerWebContents = (webContents: WebContents) => {
        if (!webContents || webContents.isDestroyed?.()) {
            return;
        }
        this.monitoredWebContents.add(webContents.id);
    };

    unregisterWebContents = (webContentsId: number) => {
        this.monitoredWebContents.delete(webContentsId);
    };

    isMonitored = (webContentsId?: number): boolean => {
        if (!webContentsId) {
            return false;
        }
        return this.monitoredWebContents.has(webContentsId);
    };

    clear = () => {
        this.monitoredWebContents.clear();
    };

    isTrustedEmbeddedOriginForServer = (serverId: string | undefined, targetUrl: string): boolean => {
        return ServerManager.isOriginTrustedForServer(serverId, targetUrl);
    };

    shouldCancelLocalNetworkRequest = async (
        details: LocalNetworkRequestDetails,
        lookup: LookupFunction = defaultLookup,
    ): Promise<boolean> => {
        if (details.webContentsId && !this.isMonitored(details.webContentsId)) {
            return false;
        }

        const serverURLs = ServerManager.getAllServers().map((server) => server.url);
        return this.shouldBlockLocalNetworkRequest(details.url, serverURLs, lookup);
    };

    evaluateLocalNetworkRequest = async (
        details: LocalNetworkRequestDetails,
        owningServerId?: string,
        lookup: LookupFunction = defaultLookup,
    ): Promise<LocalNetworkRequestEvaluation> => {
        if (details.webContentsId && !this.isMonitored(details.webContentsId)) {
            return {shouldCancel: false};
        }

        let url: URL;
        try {
            url = new URL(details.url);
        } catch {
            return {shouldCancel: true};
        }

        if (!FILTERED_PROTOCOLS.has(url.protocol)) {
            return {shouldCancel: false};
        }

        const servers = ServerManager.getAllServers();
        const serverURLs = servers.map((server) => server.url);

        if (this.isAllowedServerOrigin(url, serverURLs)) {
            return {shouldCancel: false};
        }

        const isPrivateOrLocal = await this.isLocalOrPrivateHostname(url.hostname, lookup);
        if (!isPrivateOrLocal) {
            return {shouldCancel: false};
        }

        const owningServer = servers.find((server) => server.id === owningServerId);
        const trustedMatch = owningServer ? this.findTrustedEmbeddedOrigin(url, [owningServer]) : undefined;
        if (trustedMatch) {
            return {
                shouldCancel: false,
                allowedByTrustedOrigin: true,
                serverId: trustedMatch.serverId,
                matchedOrigin: trustedMatch.matchedOrigin,
            };
        }

        return {shouldCancel: true};
    };

    shouldBlockLocalNetworkRequest = async (
        rawURL: string,
        serverURLs: URL[],
        lookup: LookupFunction = defaultLookup,
    ): Promise<boolean> => {
        let url: URL;
        try {
            url = new URL(rawURL);
        } catch {
            return true;
        }

        if (!FILTERED_PROTOCOLS.has(url.protocol)) {
            return false;
        }

        if (this.isAllowedServerOrigin(url, serverURLs)) {
            return false;
        }

        return this.isLocalOrPrivateHostname(url.hostname, lookup);
    };

    isLocalOrPrivateIPAddress = (address: string): boolean => {
        const family = isIP(address);
        if (family === 4) {
            return this.blockList.check(address, 'ipv4');
        }

        if (family === 6) {
            return this.blockList.check(address, 'ipv6');
        }

        return false;
    };

    private isAllowedServerOrigin = (url: URL, serverURLs: URL[]): boolean => {
        const targetOrigin = this.getComparableOrigin(url);
        return serverURLs.some((serverURL) => this.getComparableOrigin(serverURL) === targetOrigin);
    };

    private findTrustedEmbeddedOrigin = (
        url: URL,
        servers: ReturnType<typeof ServerManager.getAllServers>,
    ): {serverId: string; matchedOrigin: string} | undefined => {
        const targetOrigin = this.getComparableOrigin(url);

        for (const server of servers) {
            const trustedOrigins = (server as {trustedEmbeddedOrigins?: string[]}).trustedEmbeddedOrigins ?? [];
            for (const entry of trustedOrigins) {
                try {
                    const entryOrigin = this.getComparableOrigin(new URL(entry));
                    if (entryOrigin === targetOrigin) {
                        return {
                            serverId: server.id,
                            matchedOrigin: entry,
                        };
                    }
                } catch {
                    // Ignore malformed entries
                }
            }
        }

        return undefined;
    };

    private isLocalOrPrivateHostname = async (
        hostname: string,
        lookup: LookupFunction = defaultLookup,
    ): Promise<boolean> => {
        const normalizedHostname = this.normalizeHostname(hostname);

        if (this.isLocalhostHostname(normalizedHostname)) {
            return true;
        }

        if (this.isLocalOrPrivateIPAddress(normalizedHostname)) {
            return true;
        }

        try {
            const addresses = await lookup(normalizedHostname);
            return addresses.some(({address}) => this.isLocalOrPrivateIPAddress(this.normalizeHostname(address)));
        } catch {
            return false;
        }
    };

    private normalizeHostname = (hostname: string): string => {
        return hostname.toLowerCase().replace(/^\[/, '').replace(/\]$/, '').split('%')[0].replace(/\.$/, '');
    };

    private isLocalhostHostname = (hostname: string): boolean => {
        return hostname === 'localhost' || hostname.endsWith('.localhost');
    };

    private getComparableOrigin = (url: URL): string => {
        const protocol = WEBSOCKET_PROTOCOL_EQUIVALENTS[url.protocol] ?? url.protocol;
        return `${protocol}//${url.host}`;
    };
}

const localNetworkAccessManager = new LocalNetworkAccessManager();
export default localNetworkAccessManager;
