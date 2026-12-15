// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {Session} from 'electron';

import {Logger} from 'common/log';
import type {MattermostServer} from 'common/servers/MattermostServer';
import {parseURL} from 'common/utils/url';

import type {ClientConfig, RemoteInfo} from 'types/server';
import type {SAField} from 'types/sessionAttributes';

import {getServerAPI} from './serverAPI';

const log = new Logger('ServerInfo');

const isObject = (data: unknown): data is Record<string, unknown> => typeof data === 'object' && data !== null && !Array.isArray(data);

// Responses come from a remote server and are not trusted to match their declared types
const getString = (data: unknown, field: string) => {
    if (!isObject(data)) {
        return undefined;
    }
    const value = data[field];
    if (value === undefined || value === null) {
        return undefined;
    }
    if (typeof value !== 'string') {
        log.warn('Ignoring a non-string value received from the server', {field, type: Array.isArray(value) ? 'array' : typeof value});
        return undefined;
    }
    return value;
};

// Session attributes require an Enterprise Advanced tier license on the server
// (see MinimumEnterpriseAdvancedLicense in server/public/model/license.go).
// The server answers 501 to the manifest request for any other license.
const SESSION_ATTRIBUTES_LICENSE_SKUS = new Set(['advanced', 'entry']);

export class ServerInfo {
    private server: MattermostServer;
    private remoteInfo: RemoteInfo;

    constructor(server: MattermostServer) {
        this.server = server;
        this.remoteInfo = {};
    }

    pingServer = async (session?: Session) => {
        await this.getRemoteInfo<{status: string}>(
            () => {}, // No callback needed for ping, just checking if it responds
            parseURL(`${this.server.url}/api/v4/system/ping`),
            session,
        );
    };

    fetchConfigData = async (session?: Session) => {
        await this.getRemoteInfo<ClientConfig>(
            this.onGetConfig,
            parseURL(`${this.server.url}/api/v4/config/client?format=old`),
            session,
        );

        return this.remoteInfo;
    };

    fetchRemoteInfo = async () => {
        await this.fetchConfigData();
        await this.getRemoteInfo<Array<{id: string; version: string}>>(
            this.onGetPlugins,
            parseURL(`${this.server.url}/api/v4/plugins/webapp`),
        );
        await this.getRemoteInfo<{SkuShortName: string}>(
            this.onGetLicense,
            parseURL(`${this.server.url}/api/v4/license/client?format=old`),
        );
        if (this.remoteInfo.sessionAttributesEnabled) {
            await this.getRemoteInfo<SAField[]>(
                this.onGetSessionAttributesManifest,
                parseURL(`${this.server.url}/api/v4/users/sessions/attributes/manifest`),
            );
        }

        return this.remoteInfo;
    };

    private getRemoteInfo = <T>(
        callback: (data: T) => void,
        url?: URL,
        session?: Session,
    ) => {
        if (!url) {
            return Promise.reject(new Error('Malformed URL'));
        }
        return new Promise<void>((resolve, reject) => {
            getServerAPI(
                url,
                false,
                (raw: string) => {
                    try {
                        const data = JSON.parse(raw) as T;
                        callback(data);
                        resolve();
                    } catch (e) {
                        reject(e);
                    }
                },
                () => reject(new Error('Aborted')),
                (error: Error, errorReason?: {needsBasicAuth?: boolean; needsPreAuth?: boolean}) => {
                    const enhancedError = error as Error & { errorReason?: {needsBasicAuth?: boolean; needsPreAuth?: boolean} };
                    enhancedError.errorReason = errorReason;
                    reject(enhancedError);
                },
                session,
            );
        });
    };

    private onGetConfig = (data: ClientConfig) => {
        this.remoteInfo.serverVersion = getString(data, 'Version');
        this.remoteInfo.sessionAttributesEnabled = getString(data, 'FeatureFlagSessionAttributes') === 'true';
        this.remoteInfo.siteURL = getString(data, 'SiteURL');
        this.remoteInfo.siteName = getString(data, 'SiteName');
        this.remoteInfo.hasFocalboard = this.remoteInfo.hasFocalboard || getString(data, 'BuildBoards') === 'true';
        this.remoteInfo.helpLink = getString(data, 'HelpLink');
        this.remoteInfo.reportProblemLink = getString(data, 'ReportAProblemLink');
    };

    private onGetLicense = (data: {SkuShortName: string}) => {
        const licenseSku = getString(data, 'SkuShortName');
        this.remoteInfo.licenseSku = licenseSku;
        this.remoteInfo.sessionAttributesEnabled = Boolean(this.remoteInfo.sessionAttributesEnabled) &&
            licenseSku !== undefined && SESSION_ATTRIBUTES_LICENSE_SKUS.has(licenseSku);
    };

    private onGetPlugins = (data: Array<{id: string; version: string}>) => {
        let plugins: unknown[] = [];
        if (Array.isArray(data)) {
            plugins = data;
        } else {
            log.warn('Ignoring a non-array plugin list received from the server');
        }
        const hasPlugin = (id: string) => plugins.some((plugin) => isObject(plugin) && plugin.id === id);
        this.remoteInfo.hasFocalboard = this.remoteInfo.hasFocalboard || hasPlugin('focalboard');
        this.remoteInfo.hasPlaybooks = hasPlugin('playbooks');
        this.remoteInfo.hasUserSurvey = hasPlugin('com.mattermost.nps');
    };

    private onGetSessionAttributesManifest = (data: SAField[]) => {
        if (!Array.isArray(data)) {
            log.warn('Ignoring a non-array session attributes manifest received from the server');
            return;
        }
        this.remoteInfo.sessionAttributesManifest = data.filter((field: unknown) => {
            if (isObject(field)) {
                return true;
            }
            let type: string = typeof field;
            if (field === null) {
                type = 'null';
            } else if (Array.isArray(field)) {
                type = 'array';
            }
            log.warn('Ignoring a non-object session attributes manifest entry received from the server', {type});
            return false;
        });
    };
}
