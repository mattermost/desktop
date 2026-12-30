// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import EventEmitter from 'events';

import type {Theme} from '@mattermost/desktop-api';

import {
    SERVER_ADDED,
    SERVER_REMOVED,
    SERVER_URL_CHANGED,
    SERVER_NAME_CHANGED,
    SERVER_SWITCHED,
    SERVER_LOGGED_IN_CHANGED,
    SERVER_ORDER_UPDATED,
    SERVER_PRE_AUTH_SECRET_CHANGED,
    SERVER_THEME_CHANGED,
} from 'common/communication';
import Config from 'common/config';
import {Logger} from 'common/log';
import {MattermostServer} from 'common/servers/MattermostServer';
import {getFormattedPathName, isInternalURL, isValidURL, parseURL} from 'common/utils/url';

import type {ConfigServer, Server} from 'types/config';
import type {RemoteInfo} from 'types/server';

const log = new Logger('ServerManager');

export class ServerManager extends EventEmitter {
    isOriginTrustedForServer = (serverId: string | undefined, targetUrl: string): boolean => {
        if (!serverId) {
            return false;
        }
        const server = this.getServer(serverId);
        const trustedOrigins = server?.trustedEmbeddedOrigins;
        if (!Array.isArray(trustedOrigins) || trustedOrigins.length === 0) {
            return false;
        }
        try {
            const parsed = new URL(targetUrl);
            if (parsed.protocol === 'ws:') {
                parsed.protocol = 'http:';
            } else if (parsed.protocol === 'wss:') {
                parsed.protocol = 'https:';
            }
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                return false;
            }
            if (!parsed.origin || parsed.origin === 'null') {
                return false;
            }
            return trustedOrigins.includes(parsed.origin);
        } catch {
            return false;
        }
    };
    private servers: Map<string, MattermostServer>;
    private remoteInfo: Map<string, RemoteInfo>;
    private serverOrder: string[];
    private currentServerId?: string;

    constructor() {
        super();

        this.servers = new Map();
        this.remoteInfo = new Map();
        this.serverOrder = [];
    }

    hasServers = () => {
        return Boolean(this.servers.size);
    };

    getServer = (id: string) => {
        return this.servers.get(id);
    };

    getAllServers = () => {
        return [...this.servers.values()];
    };

    getOrderedServers = () => {
        return this.serverOrder.map((id) => this.servers.get(id)!);
    };

    getCurrentServerId = () => {
        return this.currentServerId;
    };

    getServerLog = (serverId: string, ...additionalPrefixes: string[]) => {
        const server = this.getServer(serverId);
        if (!server) {
            return new Logger(serverId);
        }
        return new Logger(...additionalPrefixes, serverId);
    };

    getRemoteInfo = (serverId: string) => {
        return this.remoteInfo.get(serverId);
    };

    lookupServerByURL = (inputURL: URL | string, ignoreScheme = false, allowWebSocketProtocol = false) => {
        log.silly('lookupViewByURL', {ignoreScheme});

        const parsedURL = parseURL(inputURL);
        if (!parsedURL) {
            return undefined;
        }
        return this.getAllServers().find((server) => {
            return isInternalURL(parsedURL, server.url, ignoreScheme, allowWebSocketProtocol) &&
                getFormattedPathName(parsedURL.pathname).startsWith(getFormattedPathName(server.url.pathname));
        });
    };

    addServer = (server: Server, initialLoadURL?: URL) => {
        log.debug('addServer');

        const mattermostServer = this.createServer(server, false, initialLoadURL);
        this.addServerToMap(mattermostServer, true);
        return mattermostServer;
    };

    setLoggedIn = (serverId: string, loggedIn: boolean) => {
        const server = this.servers.get(serverId);
        if (!server) {
            return;
        }
        if (server.isLoggedIn === loggedIn) {
            return;
        }
        if (!loggedIn) {
            server.theme = undefined;
        }
        server.isLoggedIn = loggedIn;
        this.servers.set(serverId, server);
        this.emit(SERVER_LOGGED_IN_CHANGED, serverId, loggedIn);
        if (!loggedIn) {
            this.emit(SERVER_THEME_CHANGED, serverId);
        }
    };

    private createServer = (server: Server, isPredefined: boolean, initialLoadURL?: URL) => {
        let newServer = new MattermostServer(server, isPredefined, initialLoadURL);
        while (this.servers.has(newServer.id)) {
            newServer = new MattermostServer(server, isPredefined, initialLoadURL);
        }
        return newServer;
    };

    private addServerToMap = (newServer: MattermostServer, setAsCurrentServer: boolean, persist: boolean = true) => {
        // This is the only place where we log the server name
        log.debug('addServerToMap', newServer.id, newServer.name);

        this.servers.set(newServer.id, newServer);
        this.serverOrder.push(newServer.id);

        if (setAsCurrentServer) {
            this.currentServerId = newServer.id;
        }

        if (persist) {
            this.persistServers();
        }
        this.emit(SERVER_ADDED, newServer.id, setAsCurrentServer);
        return newServer;
    };

    editServer = (serverId: string, server: Server) => {
        log.debug('editServer', {serverId});

        const existingServer = this.servers.get(serverId);
        if (!existingServer) {
            log.warn('Server not found', {serverId});
            return undefined;
        }

        if (existingServer.isPredefined) {
            log.warn('Cannot edit predefined server', {serverId: existingServer.id});
            return existingServer;
        }

        const events: string[] = [];
        if (existingServer.url.toString() !== parseURL(server.url)?.toString()) {
            // Emit this event whenever we update a server URL to ensure remote info is fetched
            events.push(SERVER_URL_CHANGED);
        }
        if (existingServer.name !== server.name) {
            events.push(SERVER_NAME_CHANGED);
        }

        existingServer.name = server.name;
        existingServer.updateURL(server.url);
        if (server.trustedEmbeddedOrigins !== undefined) {
            existingServer.trustedEmbeddedOrigins = server.trustedEmbeddedOrigins;
        }
        this.servers.set(serverId, existingServer);

        this.persistServers();
        events.forEach((event) => this.emit(event, serverId));
        return existingServer;
    };

    updateRemoteInfo = (serverId: string, remoteInfo: RemoteInfo, isSiteURLValidated?: boolean) => {
        log.debug('updateRemoteInfo', {serverId});

        const server = this.servers.get(serverId);
        if (!server) {
            return;
        }

        this.remoteInfo.set(serverId, remoteInfo);

        const siteURL = remoteInfo.siteURL && isValidURL(remoteInfo.siteURL) ? parseURL(remoteInfo.siteURL) : undefined;
        if (siteURL && server.url.toString() !== siteURL.toString() && isSiteURLValidated) {
            server.updateURL(siteURL);
            this.servers.set(serverId, server);
            this.emit(SERVER_URL_CHANGED, serverId);
            this.persistServers();
        }
    };

    updatePreAuthSecret = (serverId: string, preAuthSecret: string) => {
        log.debug('updatePreAuthSecret', {serverId});
        const server = this.servers.get(serverId);
        if (!server) {
            return;
        }
        server.preAuthSecret = preAuthSecret;
        this.servers.set(serverId, server);
        this.emit(SERVER_PRE_AUTH_SECRET_CHANGED, serverId);
    };

    updateTheme = (serverId: string, theme: Theme) => {
        log.debug('updateTheme', {theme});
        const server = this.servers.get(serverId);
        if (!server) {
            return;
        }
        if (!server.isLoggedIn) {
            return;
        }
        server.theme = {
            ...theme,
            isUsingSystemTheme: theme.isUsingSystemTheme ?? server.theme?.isUsingSystemTheme,
        };
        this.servers.set(serverId, server);
        this.emit(SERVER_THEME_CHANGED, serverId);
    };

    updateServerOrder = (serverOrder: string[], persist = true) => {
        log.debug('updateServerOrder', {serverOrder});

        this.serverOrder = serverOrder;
        if (persist) {
            this.persistServers();
        }
        this.emit(SERVER_ORDER_UPDATED, serverOrder);
    };

    // Remove setCurrentServer method since we only need to persist changes when switching or removing servers
    updateCurrentServer = (serverId: string, persist = true) => {
        log.debug('updateCurrentServer', {serverId});

        if (this.currentServerId === serverId) {
            return;
        }

        this.currentServerId = serverId;
        this.emit(SERVER_SWITCHED, serverId);
        if (persist) {
            this.persistServers();
        }
    };

    removeServer = (serverId: string, persist = true) => {
        log.debug('removeServer', {serverId});

        const server = this.servers.get(serverId);
        if (!server) {
            return;
        }

        let nextServer;
        if (this.currentServerId === serverId) {
            const orderedServers = this.getOrderedServers();
            const currentIndex = orderedServers.findIndex((server) => server.id === serverId);
            nextServer = orderedServers[currentIndex - 1]?.id || orderedServers[currentIndex + 1]?.id || orderedServers[0]?.id;
        }

        const index = this.serverOrder.findIndex((id) => id === serverId);
        if (index !== -1) {
            this.serverOrder.splice(index, 1);
        }
        this.remoteInfo.delete(serverId);
        this.servers.delete(serverId);

        if (nextServer) {
            this.updateCurrentServer(nextServer, persist);
        }

        this.emit(SERVER_REMOVED, server);
        if (persist) {
            this.persistServers();
        }
    };

    reloadServer = (serverId: string) => {
        log.debug('reloadServer', {serverId});

        const server = this.servers.get(serverId);
        if (!server) {
            return;
        }
        const wasCurrent = this.currentServerId === serverId;
        const originalIndex = this.serverOrder.findIndex((id) => id === serverId);

        // A reload is remove-then-re-add of the same server, so none of the
        // intermediate steps should reach disk.
        this.removeServer(serverId, false);
        const newServer = this.addServerToMap(server, wasCurrent, false);
        if (wasCurrent) {
            this.updateCurrentServer(newServer.id, false);
        }

        // Move the serverId back to its original position in serverOrder using updateServerOrder
        const newIdx = this.serverOrder.findIndex((id) => id === newServer.id);
        if (newIdx !== -1 && newIdx !== originalIndex) {
            const newOrder = [...this.serverOrder];
            newOrder.splice(newIdx, 1);
            newOrder.splice(originalIndex, 0, newServer.id);
            this.updateServerOrder(newOrder, false);
        }

        this.persistServers();
    };

    init = () => {
        this.servers.clear();
        this.remoteInfo.clear();
        this.serverOrder = [];
        this.currentServerId = undefined;

        // Add the servers from the config
        let initialServers: MattermostServer[] = [];

        // Add the unordered predefined servers first
        const unorderedPredefinedServers = Config.predefinedServers.filter((server) => {
            if (!parseURL(server.url)) {
                return false;
            }
            return !Config.localServers.some((localServer) =>
                localServer.isPredefined && parseURL(localServer.url)?.toString() === parseURL(server.url)?.toString());
        });

        // Then add the rest of the servers, sorted by order
        const restOfServers: ConfigServer[] = [];
        if (Config.enableServerManagement) {
            restOfServers.push(...Config.localServers.filter((server) => !server.isPredefined));
        }
        restOfServers.push(
            ...Config.localServers.map((server) => {
                if (!server.isPredefined) {
                    return undefined;
                }
                const predefinedServer = Config.predefinedServers.find((predefinedServer) =>
                    parseURL(predefinedServer.url)?.toString() === parseURL(server.url)?.toString());
                if (!predefinedServer) {
                    return undefined;
                }

                // Predefined servers take trustedEmbeddedOrigins only from build config or policy (Config.data),
                // not from persisted config.json entries, so removing a policy reliably revokes trust.
                const policyOrigins = (Config.data as {trustedEmbeddedOrigins?: string[]} | undefined)?.trustedEmbeddedOrigins;
                const trustedEmbeddedOrigins =
                    (predefinedServer as {trustedEmbeddedOrigins?: string[]}).trustedEmbeddedOrigins ??
                    policyOrigins;

                return {
                    ...server,
                    name: predefinedServer.name,
                    ...(trustedEmbeddedOrigins === undefined ? {} : {trustedEmbeddedOrigins}),
                };
            }).filter((server): server is ConfigServer => server !== undefined),
        );
        restOfServers.sort((a, b) => a.order - b.order);

        const policyOrigins = (Config.data as {trustedEmbeddedOrigins?: string[]} | undefined)?.trustedEmbeddedOrigins;
        unorderedPredefinedServers.forEach((server) => {
            const predefinedOrigins = (server as {trustedEmbeddedOrigins?: string[]}).trustedEmbeddedOrigins;
            const effectiveServer = policyOrigins !== undefined || predefinedOrigins !== undefined ? {...server, trustedEmbeddedOrigins: policyOrigins ?? predefinedOrigins} : server;
            initialServers.push(this.createServer(effectiveServer, true));
        });
        restOfServers.forEach((server) => {
            initialServers.push(this.createServer(server, server.isPredefined ?? false));
        });

        initialServers = this.filterOutDuplicateServers(initialServers);

        // Set the current server based on config if the user last used a local server
        // Otherwise, just use the first server
        let currentServerIndex = Config.lastActiveServer ?? 0;
        if (currentServerIndex > initialServers.length - 1) {
            currentServerIndex = initialServers.length - 1;
        }

        initialServers.forEach((server, index) => this.addServerToMap(server, currentServerIndex === index, false));
        this.persistServers();
    };

    private filterOutDuplicateServers = (servers: MattermostServer[]) => {
        const uniqueServers = new Map<string, MattermostServer>();
        servers.forEach((server) => {
            if (!uniqueServers.has(`${server.url.toString()}`) || server.isPredefined) {
                uniqueServers.set(`${server.url.toString()}`, server);
            }
        });
        return [...uniqueServers.values()];
    };

    private persistServers = () => {
        const localServers = [...this.servers.values()].
            map((srv) => ({
                name: srv.name,
                url: srv.url.toString(),
                isPredefined: srv.isPredefined,
                order: this.serverOrder.indexOf(srv.id),
                trustedEmbeddedOrigins: srv.trustedEmbeddedOrigins,
            }));
        Config.setServers(localServers, this.currentServerId ? this.getOrderedServers().findIndex((server) => server.id === this.currentServerId) : undefined);
    };
}

const serverManager = new ServerManager();
export default serverManager;
