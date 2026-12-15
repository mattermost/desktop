// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {Session} from 'electron';

import {Logger} from 'common/log';
import type {MattermostServer} from 'common/servers/MattermostServer';
import {parseURL} from 'common/utils/url';

import type {RemoteInfo} from 'types/server';
import type {SAField} from 'types/sessionAttributes';

import {getServerAPI} from './serverAPI';

const log = new Logger('ServerInfo');

// Session attributes require an Enterprise Advanced tier license on the server
// (see MinimumEnterpriseAdvancedLicense in server/public/model/license.go).
// The server answers 501 to the manifest request for any other license.
const SESSION_ATTRIBUTES_LICENSE_SKUS = new Set(['advanced', 'entry']);

const isRecord = (value: unknown): value is Record<string, unknown> => {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
};

const getStringField = (data: Record<string, unknown>, key: string): string | undefined => {
    const value = data[key];
    if (value === undefined) {
        return undefined;
    }
    if (typeof value !== 'string') {
        log.warn(`Ignoring non-string field "${key}" in server response`);
        return undefined;
    }
    return value;
};

const isSessionAttributeField = (value: unknown): value is SAField => {
    if (!isRecord(value)) {
        return false;
    }
    return typeof value.name === 'string' &&
        typeof value.type === 'string' &&
        typeof value.ttl_seconds === 'number' &&
        typeof value.grace_period_seconds === 'number' &&
        Array.isArray(value.platforms) &&
        value.platforms.every((platform) => typeof platform === 'string');
};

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
        await this.getRemoteInfo<unknown>(
            this.onGetConfig,
            parseURL(`${this.server.url}/api/v4/config/client?format=old`),
            session,
        );

        return this.remoteInfo;
    };

    fetchRemoteInfo = async () => {
        await this.fetchConfigData();
        await this.getRemoteInfo<unknown>(
            this.onGetPlugins,
            parseURL(`${this.server.url}/api/v4/plugins/webapp`),
        );
        await this.getRemoteInfo<unknown>(
            this.onGetLicense,
            parseURL(`${this.server.url}/api/v4/license/client?format=old`),
        );
        if (this.remoteInfo.sessionAttributesEnabled) {
            await this.getRemoteInfo<unknown>(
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

    private onGetConfig = (data: unknown) => {
        if (!isRecord(data)) {
            log.warn('Received invalid client config response from server');
            return;
        }
        this.remoteInfo.serverVersion = getStringField(data, 'Version');
        this.remoteInfo.sessionAttributesEnabled = getStringField(data, 'FeatureFlagSessionAttributes') === 'true';
        this.remoteInfo.siteURL = getStringField(data, 'SiteURL');
        this.remoteInfo.siteName = getStringField(data, 'SiteName');
        this.remoteInfo.hasFocalboard = Boolean(this.remoteInfo.hasFocalboard) || getStringField(data, 'BuildBoards') === 'true';
        this.remoteInfo.helpLink = getStringField(data, 'HelpLink');
        this.remoteInfo.reportProblemLink = getStringField(data, 'ReportAProblemLink');
    };

    private onGetLicense = (data: unknown) => {
        if (!isRecord(data)) {
            log.warn('Received invalid license response from server');
            this.remoteInfo.licenseSku = undefined;
            this.remoteInfo.sessionAttributesEnabled = false;
            return;
        }
        const licenseSku = getStringField(data, 'SkuShortName');
        this.remoteInfo.licenseSku = licenseSku;
        this.remoteInfo.sessionAttributesEnabled = Boolean(this.remoteInfo.sessionAttributesEnabled) &&
            Boolean(licenseSku && SESSION_ATTRIBUTES_LICENSE_SKUS.has(licenseSku));
    };

    private onGetPlugins = (data: unknown) => {
        if (!Array.isArray(data)) {
            log.warn('Received invalid plugins response from server');
            this.remoteInfo.hasFocalboard = Boolean(this.remoteInfo.hasFocalboard);
            this.remoteInfo.hasPlaybooks = false;
            this.remoteInfo.hasUserSurvey = false;
            return;
        }
        const pluginIds = new Set<string>();
        for (const plugin of data) {
            if (isRecord(plugin) && typeof plugin.id === 'string') {
                pluginIds.add(plugin.id);
            } else {
                log.warn('Ignoring invalid plugin entry in server response');
            }
        }
        this.remoteInfo.hasFocalboard = Boolean(this.remoteInfo.hasFocalboard) || pluginIds.has('focalboard');
        this.remoteInfo.hasPlaybooks = pluginIds.has('playbooks');
        this.remoteInfo.hasUserSurvey = pluginIds.has('com.mattermost.nps');
    };

    private onGetSessionAttributesManifest = (data: unknown) => {
        if (!Array.isArray(data)) {
            log.warn('Received invalid session attributes manifest response from server');
            this.remoteInfo.sessionAttributesManifest = undefined;
            return;
        }
        const validFields: SAField[] = [];
        for (const field of data) {
            if (isSessionAttributeField(field)) {
                validFields.push(field);
            } else {
                log.warn('Ignoring invalid session attribute field in server response');
            }
        }
        this.remoteInfo.sessionAttributesManifest = validFields;
    };
}
