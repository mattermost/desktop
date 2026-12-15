// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {getServerAPI} from './serverAPI';
import {ServerInfo} from './serverInfo';

jest.mock('./serverAPI', () => ({
    getServerAPI: jest.fn(),
}));

describe('main/server/serverInfo', () => {
    describe('getRemoteInfo', () => {
        const serverInfo = new ServerInfo({url: 'http://someurl.com'});
        const testData = {some: 'test'};
        const testString = JSON.stringify(testData);
        const callback = jest.fn();

        beforeEach(() => {
            getServerAPI.mockImplementation((url, auth, success) => {
                success(testString);
            });
        });

        afterEach(() => {
            callback.mockClear();
        });

        it('should return success callback when data is successfully parsed', async () => {
            await serverInfo.getRemoteInfo(callback, '/some/url');
            expect(callback).toHaveBeenCalledWith(testData);
        });

        it('should pass the provided session along with the request', async () => {
            const requestSession = {id: 'validation-session'};

            await serverInfo.pingServer(requestSession);
            expect(getServerAPI).toHaveBeenLastCalledWith(
                expect.anything(),
                false,
                expect.any(Function),
                expect.any(Function),
                expect.any(Function),
                requestSession,
            );

            await serverInfo.fetchConfigData(requestSession);
            expect(getServerAPI).toHaveBeenLastCalledWith(
                expect.anything(),
                false,
                expect.any(Function),
                expect.any(Function),
                expect.any(Function),
                requestSession,
            );
        });

        it('should reject when URL is missing', async () => {
            await expect(serverInfo.getRemoteInfo(callback)).rejects.toThrow();
            expect(callback).not.toHaveBeenCalled();
        });

        it('should reject when JSON does not parse', async () => {
            getServerAPI.mockImplementation((url, auth, success) => {
                success('T^&V*RT^&*%BDF*H^(YTNB*&F&^TB(FC');
            });
            await expect(serverInfo.getRemoteInfo(callback)).rejects.toThrow();
            expect(callback).not.toHaveBeenCalled();
        });

        it('should reject when request fails', async () => {
            getServerAPI.mockImplementation((url, auth, success, abort, fail) => {
                fail();
            });
            await expect(serverInfo.getRemoteInfo(callback)).rejects.toThrow();
            expect(callback).not.toHaveBeenCalled();
        });

        it('should not fetch session attributes manifest if session attributes are not enabled', async () => {
            getServerAPI.mockImplementation((url, auth, success) => {
                if (url.toString() === 'http://someurl.com/api/v4/config/client?format=old') {
                    success(JSON.stringify({FeatureFlagSessionAttributes: 'false'}));
                } else if (url.toString() === 'http://someurl.com/api/v4/users/sessions/attributes/manifest') {
                    success(JSON.stringify([{name: 'test', type: 'string', ttl_seconds: 30, grace_period_seconds: 60, platforms: ['desktop']}]));
                } else if (url.toString() === 'http://someurl.com/api/v4/plugins/webapp') {
                    success(JSON.stringify([]));
                } else if (url.toString() === 'http://someurl.com/api/v4/license/client?format=old') {
                    success(JSON.stringify({SkuShortName: 'professional'}));
                } else {
                    success(JSON.stringify({}));
                }
            });
            await serverInfo.fetchRemoteInfo();
            expect(serverInfo.remoteInfo.sessionAttributesManifest).toBeUndefined();
        });

        const mockServer = ({featureFlag, sku, manifest}) => {
            getServerAPI.mockImplementation((url, auth, success) => {
                if (url.toString() === 'http://someurl.com/api/v4/config/client?format=old') {
                    success(JSON.stringify({FeatureFlagSessionAttributes: featureFlag}));
                } else if (url.toString() === 'http://someurl.com/api/v4/users/sessions/attributes/manifest') {
                    success(JSON.stringify(manifest));
                } else if (url.toString() === 'http://someurl.com/api/v4/plugins/webapp') {
                    success(JSON.stringify([]));
                } else if (url.toString() === 'http://someurl.com/api/v4/license/client?format=old') {
                    success(JSON.stringify({SkuShortName: sku}));
                } else {
                    success(JSON.stringify({}));
                }
            });
        };
        const manifestURL = 'http://someurl.com/api/v4/users/sessions/attributes/manifest';
        const manifestRequested = () => getServerAPI.mock.calls.some(([url]) => url.toString() === manifestURL);
        const manifest = [{name: 'test', type: 'string', ttl_seconds: 30, grace_period_seconds: 60, platforms: ['desktop']}];

        it.each(['advanced', 'entry'])('should fetch and store the session attributes manifest when session attributes are enabled on a %s license', async (sku) => {
            const info = new ServerInfo({url: 'http://someurl.com'});
            getServerAPI.mockClear();
            mockServer({featureFlag: 'true', sku, manifest});
            await info.fetchRemoteInfo();
            expect(manifestRequested()).toBe(true);
            expect(info.remoteInfo.sessionAttributesEnabled).toBe(true);
            expect(info.remoteInfo.sessionAttributesManifest).toEqual(manifest);
        });

        it.each(['professional', 'enterprise', '', undefined])('should not request the session attributes manifest when the feature flag is on but the license is %p', async (sku) => {
            const info = new ServerInfo({url: 'http://someurl.com'});
            getServerAPI.mockClear();
            mockServer({featureFlag: 'true', sku, manifest});
            await info.fetchRemoteInfo();
            expect(manifestRequested()).toBe(false);
            expect(info.remoteInfo.sessionAttributesEnabled).toBe(false);
            expect(info.remoteInfo.sessionAttributesManifest).toBeUndefined();
        });
    });

    describe('fetchRemoteInfo', () => {
        const mockEndpoints = ({config, rawConfig, plugins, license, manifest}) => {
            getServerAPI.mockImplementation((url, auth, success) => {
                if (url.toString() === 'http://someurl.com/api/v4/config/client?format=old') {
                    success(rawConfig ?? JSON.stringify(config));
                } else if (url.toString() === 'http://someurl.com/api/v4/plugins/webapp') {
                    success(JSON.stringify(plugins));
                } else if (url.toString() === 'http://someurl.com/api/v4/license/client?format=old') {
                    success(JSON.stringify(license));
                } else if (url.toString() === 'http://someurl.com/api/v4/users/sessions/attributes/manifest') {
                    success(JSON.stringify(manifest));
                } else {
                    success(JSON.stringify({}));
                }
            });
        };

        it('should store valid fields from config, plugin, and license responses', async () => {
            mockEndpoints({
                config: {
                    Version: '10.0.0',
                    SiteURL: 'https://example.com',
                    SiteName: 'Mattermost',
                    BuildBoards: 'false',
                    HelpLink: 'https://help.example.com',
                    ReportAProblemLink: 'https://report.example.com',
                    FeatureFlagSessionAttributes: 'false',
                },
                plugins: [
                    {id: 'focalboard', version: '1.0.0'},
                    {id: 'playbooks', version: '1.0.0'},
                    {id: 'com.mattermost.nps', version: '1.0.0'},
                ],
                license: {SkuShortName: 'enterprise'},
            });

            const info = new ServerInfo({url: 'http://someurl.com'});
            const remoteInfo = await info.fetchRemoteInfo();

            expect(remoteInfo).toEqual({
                serverVersion: '10.0.0',
                siteURL: 'https://example.com',
                siteName: 'Mattermost',
                hasFocalboard: true,
                hasPlaybooks: true,
                hasUserSurvey: true,
                helpLink: 'https://help.example.com',
                reportProblemLink: 'https://report.example.com',
                licenseSku: 'enterprise',
                sessionAttributesEnabled: false,
            });
        });

        it.each([
            [
                'non-string config fields (number, boolean, object, array)',
                {
                    config: {
                        Version: 1,
                        SiteURL: 1,
                        SiteName: true,
                        BuildBoards: true,
                        HelpLink: {},
                        ReportAProblemLink: [],
                        FeatureFlagSessionAttributes: true,
                    },
                    plugins: [],
                    license: {SkuShortName: 'enterprise'},
                },
                {
                    serverVersion: undefined,
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: undefined,
                    reportProblemLink: undefined,
                    licenseSku: 'enterprise',
                    hasFocalboard: false,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: false,
                },
            ],
            [
                'alternate non-string config fields',
                {
                    config: {
                        Version: {},
                        SiteURL: true,
                        SiteName: [],
                        HelpLink: 1,
                        ReportAProblemLink: true,
                    },
                    plugins: [],
                    license: {SkuShortName: 'professional'},
                },
                {
                    serverVersion: undefined,
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: undefined,
                    reportProblemLink: undefined,
                    licenseSku: 'professional',
                    hasFocalboard: false,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: false,
                },
            ],
            [
                'null config fields',
                {
                    config: {
                        Version: null,
                        SiteURL: null,
                        SiteName: null,
                        HelpLink: null,
                        ReportAProblemLink: null,
                    },
                    plugins: [],
                    license: {SkuShortName: 'team'},
                },
                {
                    serverVersion: undefined,
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: undefined,
                    reportProblemLink: undefined,
                    licenseSku: 'team',
                    hasFocalboard: false,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: false,
                },
            ],
            [
                'non-object config payload',
                {
                    config: null,
                    plugins: [],
                    license: {SkuShortName: 'team'},
                },
                {
                    serverVersion: undefined,
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: undefined,
                    reportProblemLink: undefined,
                    licenseSku: 'team',
                    hasFocalboard: false,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: false,
                },
            ],
            [
                'non-string license SKU',
                {
                    config: {Version: '10.0.0'},
                    plugins: [],
                    license: {SkuShortName: 123},
                },
                {
                    serverVersion: '10.0.0',
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: undefined,
                    reportProblemLink: undefined,
                    licenseSku: undefined,
                    hasFocalboard: false,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: false,
                },
            ],
            [
                'non-object license payload',
                {
                    config: {Version: '10.0.0'},
                    plugins: [],
                    license: null,
                },
                {
                    serverVersion: '10.0.0',
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: undefined,
                    reportProblemLink: undefined,
                    licenseSku: undefined,
                    hasFocalboard: false,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: false,
                },
            ],
            [
                'non-array plugins payload',
                {
                    config: {Version: '10.0.0'},
                    plugins: {id: 'playbooks'},
                    license: {SkuShortName: 'team'},
                },
                {
                    serverVersion: '10.0.0',
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: undefined,
                    reportProblemLink: undefined,
                    licenseSku: 'team',
                    hasFocalboard: false,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: false,
                },
            ],
            [
                'plugins array with non-object entries',
                {
                    config: {Version: '10.0.0'},
                    plugins: [null, 1, 'str', [], {id: 123}, {id: ['playbooks']}, {id: 'playbooks', version: '1.0.0'}],
                    license: {SkuShortName: 'team'},
                },
                {
                    serverVersion: '10.0.0',
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: undefined,
                    reportProblemLink: undefined,
                    licenseSku: 'team',
                    hasFocalboard: false,
                    hasPlaybooks: true,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: false,
                },
            ],
            [
                'array config payload',
                {
                    config: ['https://example.com'],
                    plugins: [],
                    license: {SkuShortName: 'team'},
                },
                {
                    serverVersion: undefined,
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: undefined,
                    reportProblemLink: undefined,
                    licenseSku: 'team',
                    hasFocalboard: false,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: false,
                },
            ],
            [
                'primitive config payload',
                {
                    config: 'not-an-object',
                    plugins: [],
                    license: {SkuShortName: 'team'},
                },
                {
                    serverVersion: undefined,
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: undefined,
                    reportProblemLink: undefined,
                    licenseSku: 'team',
                    hasFocalboard: false,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: false,
                },
            ],
            [
                'empty string config fields',
                {
                    config: {
                        Version: '',
                        SiteURL: '',
                        SiteName: '',
                        BuildBoards: '',
                        HelpLink: '',
                        ReportAProblemLink: '',
                        FeatureFlagSessionAttributes: '',
                    },
                    plugins: [],
                    license: {SkuShortName: ''},
                },
                {
                    serverVersion: '',
                    siteURL: '',
                    siteName: '',
                    helpLink: '',
                    reportProblemLink: '',
                    licenseSku: '',
                    hasFocalboard: false,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: false,
                },
            ],
            [
                'duplicated and case-varied JSON config keys',
                {
                    rawConfig: '{"SiteURL":"https://example.com","SiteURL":1,"siteurl":"https://other.example.com","HelpLink":1,"HelpLink":"https://help.example.com"}',
                    plugins: [],
                    license: {SkuShortName: 'team'},
                },
                {
                    serverVersion: undefined,
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: 'https://help.example.com',
                    reportProblemLink: undefined,
                    licenseSku: 'team',
                    hasFocalboard: false,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: false,
                },
            ],
            [
                'array license payload with session attributes flag enabled',
                {
                    config: {Version: '10.0.0', FeatureFlagSessionAttributes: 'true', BuildBoards: 'true'},
                    plugins: null,
                    license: ['advanced'],
                },
                {
                    serverVersion: '10.0.0',
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: undefined,
                    reportProblemLink: undefined,
                    licenseSku: undefined,
                    hasFocalboard: true,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: false,
                    sessionAttributesManifest: undefined,
                },
            ],
            [
                'non-array session attributes manifest payload',
                {
                    config: {Version: '10.0.0', FeatureFlagSessionAttributes: 'true'},
                    plugins: [],
                    license: {SkuShortName: 'advanced'},
                    manifest: {name: 'client_ip_address'},
                },
                {
                    serverVersion: '10.0.0',
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: undefined,
                    reportProblemLink: undefined,
                    licenseSku: 'advanced',
                    hasFocalboard: false,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: true,
                    sessionAttributesManifest: undefined,
                },
            ],
            [
                'session attributes manifest with invalid and valid entries',
                {
                    config: {Version: '10.0.0', FeatureFlagSessionAttributes: 'true'},
                    plugins: [],
                    license: {SkuShortName: 'advanced'},
                    manifest: [
                        null,
                        1,
                        'bad',
                        [],
                        {name: 1, type: 'string', ttl_seconds: 30, grace_period_seconds: 60, platforms: ['desktop']},
                        {name: 'a', type: 2, ttl_seconds: 30, grace_period_seconds: 60, platforms: ['desktop']},
                        {name: 'b', type: 'string', ttl_seconds: '30', grace_period_seconds: 60, platforms: ['desktop']},
                        {name: 'c', type: 'string', ttl_seconds: 30, grace_period_seconds: null, platforms: ['desktop']},
                        {name: 'd', type: 'string', ttl_seconds: 30, grace_period_seconds: 60, platforms: 'desktop'},
                        {name: 'e', type: 'string', ttl_seconds: 30, grace_period_seconds: 60, platforms: ['desktop', 1]},
                        {name: 'client_ip_address', type: 'string', ttl_seconds: 30, grace_period_seconds: 60, platforms: ['desktop'], options: ['extra']},
                    ],
                },
                {
                    serverVersion: '10.0.0',
                    siteURL: undefined,
                    siteName: undefined,
                    helpLink: undefined,
                    reportProblemLink: undefined,
                    licenseSku: 'advanced',
                    hasFocalboard: false,
                    hasPlaybooks: false,
                    hasUserSurvey: false,
                    sessionAttributesEnabled: true,
                    sessionAttributesManifest: [
                        {name: 'client_ip_address', type: 'string', ttl_seconds: 30, grace_period_seconds: 60, platforms: ['desktop'], options: ['extra']},
                    ],
                },
            ],
        ])('should ignore unexpected types in %s', async (_, responses, expected) => {
            mockEndpoints(responses);
            const info = new ServerInfo({url: 'http://someurl.com'});
            const remoteInfo = await info.fetchRemoteInfo();

            expect(remoteInfo.serverVersion).toBe(expected.serverVersion);
            expect(remoteInfo.siteURL).toBe(expected.siteURL);
            expect(remoteInfo.siteName).toBe(expected.siteName);
            expect(remoteInfo.helpLink).toBe(expected.helpLink);
            expect(remoteInfo.reportProblemLink).toBe(expected.reportProblemLink);
            expect(remoteInfo.licenseSku).toBe(expected.licenseSku);
            expect(Boolean(remoteInfo.hasFocalboard)).toBe(expected.hasFocalboard);
            expect(Boolean(remoteInfo.hasPlaybooks)).toBe(expected.hasPlaybooks);
            expect(Boolean(remoteInfo.hasUserSurvey)).toBe(expected.hasUserSurvey);
            expect(Boolean(remoteInfo.sessionAttributesEnabled)).toBe(expected.sessionAttributesEnabled);
            expect(remoteInfo.sessionAttributesManifest).toEqual(expected.sessionAttributesManifest);
        });
    });
});
