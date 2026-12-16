// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {Session} from 'electron';

import {Logger} from 'common/log';
import type {MattermostServer} from 'common/servers/MattermostServer';
import {parseURL} from 'common/utils/url';
import {
    validateServerClientConfig,
    validateServerLicense,
    validateServerPlugins,
    validateSessionAttributesManifest,
} from 'common/Validator';

import type {RemoteInfo} from 'types/server';

import {getServerAPI} from './serverAPI';

const log = new Logger('ServerInfo');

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
        const config = validateServerClientConfig(data);
        if (!config) {
            log.warn('Received invalid client config response from server');
            return;
        }
        this.remoteInfo.serverVersion = config.Version;
        this.remoteInfo.sessionAttributesEnabled = config.FeatureFlagSessionAttributes === 'true';
        this.remoteInfo.siteURL = config.SiteURL;
        this.remoteInfo.siteName = config.SiteName;
        this.remoteInfo.hasFocalboard = Boolean(this.remoteInfo.hasFocalboard) || config.BuildBoards === 'true';
        this.remoteInfo.helpLink = config.HelpLink;
        this.remoteInfo.reportProblemLink = config.ReportAProblemLink;
    };

    private onGetLicense = (data: unknown) => {
        const license = validateServerLicense(data);
        if (!license) {
            log.warn('Received invalid license response from server');
            this.remoteInfo.licenseSku = undefined;
            this.remoteInfo.sessionAttributesEnabled = false;
            return;
        }
        const licenseSku = license.SkuShortName;
        this.remoteInfo.licenseSku = licenseSku;
        this.remoteInfo.sessionAttributesEnabled = Boolean(this.remoteInfo.sessionAttributesEnabled) &&
            Boolean(licenseSku && SESSION_ATTRIBUTES_LICENSE_SKUS.has(licenseSku));
    };

    private onGetPlugins = (data: unknown) => {
        const plugins = validateServerPlugins(data);
        if (!plugins) {
            log.warn('Received invalid plugins response from server');
            this.remoteInfo.hasFocalboard = Boolean(this.remoteInfo.hasFocalboard);
            this.remoteInfo.hasPlaybooks = false;
            this.remoteInfo.hasUserSurvey = false;
            return;
        }
        const pluginIds = new Set(plugins.map((plugin) => plugin.id));
        this.remoteInfo.hasFocalboard = Boolean(this.remoteInfo.hasFocalboard) || pluginIds.has('focalboard');
        this.remoteInfo.hasPlaybooks = pluginIds.has('playbooks');
        this.remoteInfo.hasUserSurvey = pluginIds.has('com.mattermost.nps');
    };

    private onGetSessionAttributesManifest = (data: unknown) => {
        const manifest = validateSessionAttributesManifest(data);
        if (!manifest) {
            log.warn('Received invalid session attributes manifest response from server');
            this.remoteInfo.sessionAttributesManifest = undefined;
            return;
        }
        this.remoteInfo.sessionAttributesManifest = manifest;
    };
}
