// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createHash} from 'crypto';

import {type Certificate, type WebContents, type Event, app, type AuthenticationResponseDetails, type AuthInfo} from 'electron';

import MainWindow from 'app/mainWindow/mainWindow';
import ModalManager from 'app/mainWindow/modals/modalManager';
import WebContentsManager from 'app/views/webContentsManager';
import {SERVER_REMOVED, SERVER_URL_CHANGED} from 'common/communication';
import {ModalConstants} from 'common/constants';
import {SECURE_STORAGE_KEYS} from 'common/constants/secureStorage';
import {Logger} from 'common/log';
import type {MattermostServer} from 'common/servers/MattermostServer';
import ServerManager from 'common/servers/serverManager';
import {getFormattedPathName, isTrustedURL as isTrustedURLHelper, parseURL} from 'common/utils/url';
import secureStorage from 'main/secureStorage';
import {getLocalPreload} from 'main/utils';

import type {LoginModalData} from 'types/auth';
import type {CertificateModalData} from 'types/certificate';

const log = new Logger('PreAuthManager');
const preload = getLocalPreload('internalAPI.js');
const loginModalHtml = 'mattermost-desktop://renderer/loginModal.html';
const preAuthModalHtml = 'mattermost-desktop://renderer/preAuthHeaderModal.html';
const html = 'mattermost-desktop://renderer/certificateModal.html';
const HOST_PORT_PATTERN = /^(?:\[([0-9a-fA-F:]+)\]|([a-zA-Z0-9.-]+)):(\d{1,5})$/;

type RememberedClientCert = {
    serverUrl: string;
    certId: string;
};

export class PreAuthManager {
    private rememberedClientCerts: Map<string, RememberedClientCert>;
    private knownServerUrls: Map<string, string>;
    private certStateGeneration: number;

    constructor() {
        this.rememberedClientCerts = new Map();
        this.knownServerUrls = new Map();
        this.certStateGeneration = 0;

        app.on('select-client-certificate', this.handleClientCert);
        app.on('login', this.handleBasicAuth);

        ServerManager.on(SERVER_REMOVED, this.handleServerRemoved);
        ServerManager.on(SERVER_URL_CHANGED, this.handleServerUrlChanged);
    }

    preAuthHeaderOnHeadersReceivedHander = (
        details: Electron.OnHeadersReceivedListenerDetails,
        callback: (headersReceivedResponse: Electron.HeadersReceivedResponse) => void,
    ) => {
        if (!details.responseHeaders) {
            return false;
        }

        // We have to check for case insensitivity ourselves because the Electron API is case sensitive for some reason
        // Relevant Electron issue: https://github.com/electron/electron/issues/48365
        const headerName = Object.keys(details.responseHeaders).find((key) => key.toLowerCase() === 'x-reject-reason');
        if (headerName && details.responseHeaders[headerName]?.includes('pre-auth')) {
            const server = ServerManager.lookupServerByURL(details.url, false, true);
            if (server) {
                this.handlePreAuthSecret(server.url.toString(), server.id, async (secret) => {
                    if (secret) {
                        ServerManager.updatePreAuthSecret(server.id, secret);
                        await secureStorage.setSecret(server.url.toString(), SECURE_STORAGE_KEYS.PREAUTH, secret);
                        callback({cancel: true});
                        return;
                    }
                    callback({responseHeaders: details.responseHeaders});
                }, Boolean(server.preAuthSecret));

                return true;
            }
        }

        return false;
    };

    injectPreAuthSecret = (
        details: Electron.OnBeforeSendHeadersListenerDetails,
    ): Record<string, string | string[]> => {
        const server = ServerManager.lookupServerByURL(details.url, false, true);
        if (server?.preAuthSecret && !('X-Mattermost-Preauth-Secret' in details.requestHeaders)) {
            return {
                'X-Mattermost-Preauth-Secret': server.preAuthSecret,
            };
        }
        return {};
    };

    loadPreAuthSecretForServer = async (serverId: string) => {
        const server = ServerManager.getServer(serverId);
        if (!server) {
            return;
        }
        const generation = this.certStateGeneration;
        this.trackServerUrl(server.id, server.url);
        try {
            const secret = await secureStorage.getSecret(server.url.toString(), SECURE_STORAGE_KEYS.PREAUTH);
            if (secret) {
                ServerManager.updatePreAuthSecret(server.id, secret);
            }
        } catch (error) {
            log.warn('Failed to load pre-auth secret for server:', {serverId: server.id, error});
        }
        await this.loadClientCertForServer(serverId, generation);
    };

    loadClientCertForServer = async (serverId: string, expectedGeneration?: number) => {
        const generation = expectedGeneration ?? this.certStateGeneration;
        if (this.certStateGeneration !== generation) {
            return;
        }
        const server = ServerManager.getServer(serverId);
        if (!server) {
            return;
        }
        const serverUrl = this.normalizeServerUrl(server.url);
        if (serverUrl) {
            this.knownServerUrls.set(server.id, serverUrl);
        }
        try {
            const certId = await secureStorage.getSecret(server.url.toString(), SECURE_STORAGE_KEYS.CLIENT_CERT);
            if (certId && this.certStateGeneration === generation && serverUrl && this.normalizeServerUrl(server.url) === serverUrl) {
                this.rememberedClientCerts.set(server.id, {serverUrl, certId});
            }
        } catch (error) {
            log.warn('Failed to load remembered client certificate for server:', {serverId: server.id, error});
        }
    };

    clearClientCertForServer = async (server: MattermostServer) => {
        log.debug('clearClientCertForServer', {serverId: server.id});

        this.certStateGeneration++;
        const normalizedServerUrl = this.normalizeServerUrl(server.url);
        const urlsToDelete = new Set<string>([server.url.toString()]);

        const remembered = this.rememberedClientCerts.get(server.id);
        if (remembered) {
            urlsToDelete.add(remembered.serverUrl);
            this.rememberedClientCerts.delete(server.id);
        }

        const trackedUrl = this.knownServerUrls.get(server.id);
        if (trackedUrl) {
            urlsToDelete.add(trackedUrl);
            this.knownServerUrls.delete(server.id);
        }

        if (normalizedServerUrl) {
            for (const [id, entry] of this.rememberedClientCerts.entries()) {
                if (entry.serverUrl === normalizedServerUrl) {
                    urlsToDelete.add(entry.serverUrl);
                    this.rememberedClientCerts.delete(id);
                }
            }
            for (const [id, url] of this.knownServerUrls.entries()) {
                if (url === normalizedServerUrl) {
                    urlsToDelete.add(url);
                    this.knownServerUrls.delete(id);
                }
            }
        }

        await this.deletePersistedClientCerts(urlsToDelete);
    };

    clearAllClientCerts = async () => {
        log.debug('clearAllClientCerts');

        this.certStateGeneration++;
        const urlsToDelete = new Set<string>();
        for (const entry of this.rememberedClientCerts.values()) {
            urlsToDelete.add(entry.serverUrl);
        }
        this.rememberedClientCerts.clear();

        for (const url of this.knownServerUrls.values()) {
            urlsToDelete.add(url);
        }
        this.knownServerUrls.clear();

        if (typeof ServerManager.getAllServers === 'function') {
            for (const server of ServerManager.getAllServers() ?? []) {
                urlsToDelete.add(server.url.toString());
            }
        }

        if (typeof secureStorage.getAllSecretKeys === 'function') {
            try {
                const keys = await secureStorage.getAllSecretKeys();
                const suffix = `:${SECURE_STORAGE_KEYS.CLIENT_CERT}`;
                for (const key of keys ?? []) {
                    if (key.endsWith(suffix)) {
                        urlsToDelete.add(key.slice(0, -suffix.length));
                    }
                }
            } catch (error) {
                log.warn('Failed to list remembered client certificates:', {error});
            }
        }

        await this.deletePersistedClientCerts(urlsToDelete);
    };

    private deletePersistedClientCerts = async (serverUrls: Iterable<string>) => {
        await [...serverUrls].reduce(async (chain, serverUrl) => {
            await chain;
            try {
                await secureStorage.deleteSecret(serverUrl, SECURE_STORAGE_KEYS.CLIENT_CERT);
            } catch (error) {
                log.warn('Failed to clear remembered client certificate:', {error});
            }
        }, Promise.resolve());
    };

    private handlePreAuthSecret = (
        url: string,
        serverId: string,
        callback: (preAuthSecret?: string) => void,
        hasError: boolean,
    ) => {
        log.debug('handlePreAuthSecret');

        if (!this.isTrustedURL(url)) {
            log.info('URL is not trusted. Skipping pre auth secret');
            return;
        }

        const mainWindow = MainWindow.get();
        if (!mainWindow) {
            return;
        }
        const modalKey = `${ModalConstants.PRE_AUTH_MODAL}-${url}`;
        const modalPromise = ModalManager.addModal<{url: string; hasError: boolean}, string>(
            modalKey, preAuthModalHtml, preload, {url, hasError}, mainWindow, false, serverId);
        if (modalPromise) {
            modalPromise.then((secret) => {
                callback(secret.trim());
            }).catch((err) => {
                log.error('Error processing login request', {err});
                callback();
            });
        }
    };

    private handleServerRemoved = (server: MattermostServer) => {
        log.debug('handleServerRemoved', {serverId: server.id});

        this.certStateGeneration++;
        const remembered = this.rememberedClientCerts.get(server.id);
        this.rememberedClientCerts.delete(server.id);
        const trackedUrl = this.knownServerUrls.get(server.id);
        this.knownServerUrls.delete(server.id);

        // Clean up associated secret
        try {
            Promise.resolve(secureStorage.deleteSecret(server.url.toString(), SECURE_STORAGE_KEYS.PREAUTH)).catch((error) => {
                log.warn('Failed to clean up secure secret for removed server:', {error});
            });
        } catch (error) {
            log.warn('Failed to clean up secure secret for removed server:', {error});
        }

        const urlsToDelete = new Set<string>([server.url.toString()]);
        if (remembered?.serverUrl) {
            urlsToDelete.add(remembered.serverUrl);
        }
        if (trackedUrl) {
            urlsToDelete.add(trackedUrl);
        }
        for (const url of urlsToDelete) {
            this.deletePersistedClientCert(url);
        }
    };

    private handleServerUrlChanged = (serverId: string) => {
        log.debug('handleServerUrlChanged', {serverId});

        this.certStateGeneration++;
        const remembered = this.rememberedClientCerts.get(serverId);
        this.rememberedClientCerts.delete(serverId);
        const trackedUrl = this.knownServerUrls.get(serverId);
        this.knownServerUrls.delete(serverId);

        const urlsToDelete = new Set<string>();
        if (remembered?.serverUrl) {
            urlsToDelete.add(remembered.serverUrl);
        }
        if (trackedUrl) {
            urlsToDelete.add(trackedUrl);
        }
        for (const url of urlsToDelete) {
            this.deletePersistedClientCert(url);
        }

        const updatedServer = ServerManager.getServer(serverId);
        if (updatedServer) {
            this.trackServerUrl(serverId, updatedServer.url);
        }
    };

    private deletePersistedClientCert = (serverUrl: string) => {
        try {
            Promise.resolve(secureStorage.deleteSecret(serverUrl, SECURE_STORAGE_KEYS.CLIENT_CERT)).catch((error) => {
                log.warn('Failed to clean up remembered client certificate:', {error});
            });
        } catch (error) {
            log.warn('Failed to clean up remembered client certificate:', {error});
        }
    };

    private handleClientCert = (
        event: Event,
        webContents: WebContents | null,
        url: string,
        list: Certificate[],
        callback: (certificate?: Certificate) => void,
    ) => {
        log.debug('handleClientCert');

        if (list.length === 0) {
            log.info('There were 0 candidate certificates. Skipping certificate selection');
            return;
        }

        event.preventDefault(); // prevent the app from getting the first certificate available

        const configuredServer = this.getConfiguredServer(url);
        if (configuredServer) {
            const rememberedCert = this.getRememberedClientCert(configuredServer, list);
            if (rememberedCert) {
                log.debug('Using remembered client certificate for configured server', {serverId: configuredServer.id});
                callback(rememberedCert);
                return;
            }
        }

        const mainWindow = MainWindow.get();
        if (!mainWindow) {
            log.info('No main window found. Skipping certificate selection');
            return;
        }
        const serverId = webContents ? WebContentsManager.getViewByWebContentsId(webContents.id)?.serverId : undefined;
        const canRemember = Boolean(configuredServer);
        const generation = this.certStateGeneration;
        const modalPromise = ModalManager.addModal<CertificateModalData, {cert: Certificate; remember?: boolean}>(
            `${ModalConstants.CERTIFICATE_MODAL}-${url}`, html, preload, {url, list, canRemember}, mainWindow, false,
            serverId,
        );
        if (modalPromise) {
            modalPromise.then((data) => {
                const selectedCert = this.findCandidateClientCert(data?.cert, list);
                if (!selectedCert) {
                    callback();
                    return;
                }
                if (data?.remember && configuredServer && this.certStateGeneration === generation) {
                    this.rememberClientCert(configuredServer, selectedCert, list);
                }
                callback(selectedCert);
            }).catch((err) => {
                log.error('Error processing certificate selection', {err});
                callback();
            });
        }
    };

    private safeParseURL = (input: string | URL): URL | undefined => {
        try {
            return parseURL(input);
        } catch {
            return undefined;
        }
    };

    private normalizeServerUrl = (url: URL | string): string | undefined => {
        const parsed = this.safeParseURL(url);
        if (!parsed) {
            return undefined;
        }
        return `${parsed.origin.toLowerCase()}${getFormattedPathName(parsed.pathname)}`;
    };

    private trackServerUrl = (serverId: string, url: URL | string) => {
        const normalizedUrl = this.normalizeServerUrl(url);
        if (normalizedUrl) {
            this.knownServerUrls.set(serverId, normalizedUrl);
        }
    };

    private parseClientCertURL = (rawUrl: string): URL | undefined => {
        if (!rawUrl || typeof rawUrl !== 'string') {
            return undefined;
        }

        let candidate = rawUrl;
        if (!rawUrl.includes('://')) {
            const match = HOST_PORT_PATTERN.exec(rawUrl);
            if (!match) {
                return undefined;
            }
            const [, ipv6Host, host, portStr] = match;
            const portNum = Number(portStr);
            if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
                return undefined;
            }
            const formattedHost = ipv6Host ? `[${ipv6Host}]` : host;
            if (portStr === '443') {
                candidate = `https://${formattedHost}`;
            } else if (portStr === '80') {
                candidate = `http://${formattedHost}`;
            } else {
                candidate = `https://${formattedHost}:${portStr}`;
            }
        }

        const parsed = this.safeParseURL(candidate);
        if (!parsed) {
            return undefined;
        }

        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:' && parsed.protocol !== 'wss:' && parsed.protocol !== 'ws:') {
            return undefined;
        }

        if (parsed.username || parsed.password) {
            return undefined;
        }

        return parsed;
    };

    private getConfiguredServer = (rawUrl: string): MattermostServer | undefined => {
        const parsedURL = this.parseClientCertURL(rawUrl);
        if (!parsedURL) {
            return undefined;
        }

        const server = ServerManager.lookupServerByURL(parsedURL, false, true);
        if (!server) {
            return undefined;
        }

        const serverURL = this.safeParseURL(server.url);
        if (!serverURL) {
            return undefined;
        }

        const schemeMatches = parsedURL.protocol === serverURL.protocol ||
            (parsedURL.protocol === 'wss:' && serverURL.protocol === 'https:') ||
            (parsedURL.protocol === 'ws:' && serverURL.protocol === 'http:');
        if (!schemeMatches || parsedURL.host.toLowerCase() !== serverURL.host.toLowerCase()) {
            return undefined;
        }

        if (!getFormattedPathName(parsedURL.pathname).startsWith(getFormattedPathName(serverURL.pathname))) {
            return undefined;
        }

        return server;
    };

    private getClientCertIdentifier = (cert: Certificate | undefined): string | undefined => {
        if (!cert || typeof cert !== 'object') {
            return undefined;
        }

        const parts: string[] = [];
        if (typeof cert.fingerprint === 'string' && cert.fingerprint.length > 0) {
            parts.push(`fp:${cert.fingerprint}`);
        }
        if (typeof cert.data === 'string' && cert.data.length > 0) {
            const hash = createHash('sha256').update(cert.data).digest('hex');
            parts.push(`data:${hash}`);
        }

        return parts.length > 0 ? parts.join('|') : undefined;
    };

    private findCandidateClientCert = (cert: Certificate | undefined, list: Certificate[]): Certificate | undefined => {
        const certId = this.getClientCertIdentifier(cert);
        if (!certId) {
            return undefined;
        }

        return list.find((candidate) => this.getClientCertIdentifier(candidate) === certId);
    };

    private getRememberedClientCert = (server: MattermostServer, list: Certificate[]): Certificate | undefined => {
        const entry = this.rememberedClientCerts.get(server.id);
        if (!entry) {
            return undefined;
        }

        const currentServerUrl = this.normalizeServerUrl(server.url);
        if (!currentServerUrl || entry.serverUrl !== currentServerUrl) {
            return undefined;
        }

        return list.find((cert) => this.getClientCertIdentifier(cert) === entry.certId);
    };

    private rememberClientCert = (server: MattermostServer, cert: Certificate, list: Certificate[]) => {
        const selectedCert = this.findCandidateClientCert(cert, list);
        const certId = this.getClientCertIdentifier(selectedCert);
        if (!certId) {
            return;
        }

        const serverUrl = this.normalizeServerUrl(server.url);
        if (!serverUrl) {
            return;
        }

        this.knownServerUrls.set(server.id, serverUrl);
        this.rememberedClientCerts.set(server.id, {serverUrl, certId});
        try {
            Promise.resolve(secureStorage.setSecret(server.url.toString(), SECURE_STORAGE_KEYS.CLIENT_CERT, certId)).catch((error) => {
                log.warn('Failed to persist remembered client certificate:', {serverId: server.id, error});
            });
        } catch (error) {
            log.warn('Failed to persist remembered client certificate:', {serverId: server.id, error});
        }
    };

    private handleBasicAuth = (
        event: Event,
        webContents: WebContents | null,
        request: AuthenticationResponseDetails,
        authInfo: AuthInfo,
        callback: (username?: string, password?: string) => void,
    ) => {
        log.debug('handleBasicAuth');
        event.preventDefault();

        if (!this.isTrustedURL(request.url)) {
            log.info('URL is not trusted. Skipping basic auth');
            return;
        }

        const mainWindow = MainWindow.get();
        if (!mainWindow) {
            return;
        }
        const viewServerId = webContents ? WebContentsManager.getViewByWebContentsId(webContents.id)?.serverId : undefined;
        const serverId = viewServerId ?? ServerManager.lookupServerByURL(request.url)?.id;
        const serverUrl = serverId ? ServerManager.getServer(serverId)?.url.toString() : request.url;
        const modalKey = authInfo.isProxy ? `${ModalConstants.PROXY_LOGIN_MODAL}-${authInfo.host}` : `${ModalConstants.LOGIN_MODAL}-${serverUrl}`;
        const modalPromise = ModalManager.addModal<LoginModalData, {username: string; password: string}>(
            modalKey, loginModalHtml, preload, {request, authInfo}, mainWindow, false, authInfo.isProxy ? undefined : serverId);
        if (modalPromise) {
            modalPromise.then((data) => {
                const {username, password} = data;
                callback(username, password);
            }).catch((err) => {
                log.error('Error processing login request', {err});
                callback();
            });
        }
    };

    private isTrustedURL = (url: string): boolean => {
        const parsedURL = parseURL(url);
        if (!parsedURL) {
            return false;
        }

        const server = ServerManager.lookupServerByURL(parsedURL);
        return (server && isTrustedURLHelper(parsedURL, server.url)) || false;
    };
}

const preAuthManager = new PreAuthManager();
export default preAuthManager;
