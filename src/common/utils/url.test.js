// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
'use strict';

import {MAX_URL_LENGTH} from 'common/constants';
import {
    getFormattedPathName,
    getInitialLoadURL,
    isUrlType,
    isValidURL,
    isValidURI,
    normalizeServerURL,
    parseURL,
    isInternalURL,
    isCallsPopOutURL,
    isTrustedURL,
} from 'common/utils/url';

describe('common/utils/url', () => {
    describe('getFormattedPathName', () => {
        it('should add trailing slash', () => {
            const unformattedPathName = '/aAbBbB/cC/DdeR';
            expect(getFormattedPathName(unformattedPathName)).toBe('/aAbBbB/cC/DdeR/');
        });
    });
    describe('parseURL', () => {
        it('should return the URL if it is already a URL', () => {
            const url = new URL('http://mattermost.com');
            expect(parseURL(url)).toBe(url);
        });

        it('should return undefined when a bad url is passed', () => {
            const badURL = 'not-a-real-url-at-all';
            expect(parseURL(badURL)).toBe(undefined);
        });

        it('should remove duplicate slashes in a URL when parsing', () => {
            const urlWithExtraSlashes = 'https://mattermost.com//sub//path//example';
            const parsedURL = parseURL(urlWithExtraSlashes);

            expect(parsedURL.toString()).toBe('https://mattermost.com/sub/path/example');
        });

        it('should preserve triple slashes for non-special schemes', () => {
            const onenoteUrl = 'onenote:///D:/OneNote/Test.one#section';
            const parsedURL = parseURL(onenoteUrl);

            expect(parsedURL).toBeDefined();
            expect(parsedURL.protocol).toBe('onenote:');
            expect(parsedURL.toString()).toBe(onenoteUrl);
        });

        it('should preserve file:/// URLs', () => {
            const fileUrl = 'file:///C:/Users/test.txt';
            const parsedURL = parseURL(fileUrl);

            expect(parsedURL).toBeDefined();
            expect(parsedURL.protocol).toBe('file:');
            expect(parsedURL.toString()).toBe(fileUrl);
        });

        it('should reject URLs with literal null bytes', () => {
            expect(parseURL('customproto:///path\x00malicious')).toBeUndefined();
        });

        it('should reject URLs with percent-encoded null bytes', () => {
            expect(parseURL('customproto:///path%00malicious')).toBeUndefined();
        });

        it('should reject URLs longer than the maximum allowed length', () => {
            const oversizedURL = `http://example.com/${'A'.repeat(MAX_URL_LENGTH)}`;
            expect(parseURL(oversizedURL)).toBeUndefined();
        });

        it('should accept URLs at exactly the maximum allowed length', () => {
            const prefix = 'http://example.com/';
            const padding = 'A'.repeat(MAX_URL_LENGTH - prefix.length);
            const maxLengthURL = `${prefix}${padding}`;
            expect(maxLengthURL.length).toBe(MAX_URL_LENGTH);
            expect(parseURL(maxLengthURL)).toBeDefined();
        });
    });

    describe('normalizeServerURL', () => {
        it('should normalize string and URL inputs with lowercase scheme/host and trailing slash', () => {
            expect(normalizeServerURL('HTTPS://Mattermost.Example.COM')).toBe('https://mattermost.example.com/');
            expect(normalizeServerURL(new URL('HTTPS://Mattermost.Example.COM/SubPath'))).toBe('https://mattermost.example.com/SubPath/');
            expect(normalizeServerURL('https://mattermost.example.com/subpath/')).toBe('https://mattermost.example.com/subpath/');
        });

        it('should preserve non-default port and subpaths while stripping credentials, query, and hash', () => {
            expect(normalizeServerURL('https://user:pass@Example.COM:8065/mm/app?foo=bar#section')).toBe('https://example.com:8065/mm/app/');
            expect(normalizeServerURL('https://Example.COM:443/mm?foo=bar#section')).toBe('https://example.com/mm/');
        });

        it('should collapse duplicate slashes in string URLs', () => {
            expect(normalizeServerURL('https://mattermost.example.com//sub//path')).toBe('https://mattermost.example.com/sub/path/');
        });

        it('should return undefined for invalid URLs', () => {
            expect(normalizeServerURL('not-a-valid-url')).toBeUndefined();
            expect(normalizeServerURL('')).toBeUndefined();
        });
    });

    describe('isValidURL', () => {
        it('should be true for a valid web url', () => {
            const testURL = 'https://developers.mattermost.com/';
            expect(isValidURL(testURL)).toBe(true);
        });
        it('should be true for a valid, non-https web url', () => {
            const testURL = 'http://developers.mattermost.com/';
            expect(isValidURL(testURL)).toBe(true);
        });
        it('should be true for an invalid, self-defined, top-level domain', () => {
            const testURL = 'https://www.example.x';
            expect(isValidURL(testURL)).toBe(true);
        });
        it('should be true for a file download url', () => {
            const testURL = 'https://community.mattermost.com/api/v4/files/ka3xbfmb3ffnmgdmww8otkidfw?download=1';
            expect(isValidURL(testURL)).toBe(true);
        });
        it('should be true for a permalink url', () => {
            const testURL = 'https://community.mattermost.com/test-channel/pl/pdqowkij47rmbyk78m5hwc7r6r';
            expect(isValidURL(testURL)).toBe(true);
        });
        it('should be true for a valid, internal domain', () => {
            const testURL = 'https://mattermost.company-internal';
            expect(isValidURL(testURL)).toBe(true);
        });
        it('should be true for a second, valid internal domain', () => {
            const testURL = 'https://serverXY/mattermost';
            expect(isValidURL(testURL)).toBe(true);
        });
        it('should be true for a valid, non-https internal domain', () => {
            const testURL = 'http://mattermost.local';
            expect(isValidURL(testURL)).toBe(true);
        });
        it('should be true for a valid, non-https, ip address with port number', () => {
            const testURL = 'http://localhost:8065';
            expect(isValidURL(testURL)).toBe(true);
        });

        // Checks the hostname after the url is parsed. A percent-encoded comma or asterisk is decoded first.
        // A host that is one mark, or has that mark in the middle or at the end, is left out.
        // A value with no scheme, an empty url, and a url that is only a scheme are left out.
        // An underscore host, an IPv6 host, a host of letters and dots, and a trailing dot stay accepted.
        it.each([
            ['https://a,b.example', false],
            ['https://a;b.example', false],
            ['https://a*.example', false],
            ['https://.example.com', false],
            ['https://a%2A.example', false],
            ['https://a%2C.example', false],
            ['https://a%3B.example', false],
            ['https://%2Eexample.com', false],
            ['https://*', false],
            ['https://,', false],
            ['https://;', false],
            ['https://.', false],
            ['https://example.com,', false],
            ['https://example.com;', false],
            ['https://example.com*', false],
            ['https://ex*ample.com', false],
            ['https://example.com ', false],
            ['https://*,*.example', false],
            ['*,*.example', false],
            ['a,b.example', false],
            ['https://', false],
            ['', false],
            ['https://a\uFF0Ab.example', false],
            ['https://a\uFF0Cb.example', false],
            ['https://a\uFF1Bb.example', false],
            ['https://\u3002example.com', false],
            ['https://A,B.EXAMPLE', false],
            ['https://user:pass@a,b.example', false],
            ['https://internal_host.example', true],
            ['https://[2001:db8::1]/', true],
            ['https://good.example', true],
            ['https://example.com.', true],
        ])('should treat %s as a server url: %s', (url, expected) => {
            expect(isValidURL(url)).toBe(expected);
        });
    });
    describe('isValidURI', () => {
        it('should be true for a deeplink url', () => {
            const testURL = 'mattermost://community-release.mattermost.com/core/channels/developers';
            expect(isValidURI(testURL)).toBe(true);
        });
        it('should be false for a malicious url', () => {
            const testURL = String.raw`mattermost:///" --data-dir "\\deans-mbp\mattermost`;
            expect(isValidURI(testURL)).toBe(false);
        });
    });

    describe('isInternalURL', () => {
        it('should return false on different hosts', () => {
            const baseURL = new URL('http://mattermost.com');
            const externalURL = new URL('http://google.com');

            expect(isInternalURL(externalURL, baseURL)).toBe(false);
        });

        it('should return false on different ports', () => {
            const baseURL = new URL('http://mattermost.com:8080');
            const externalURL = new URL('http://mattermost.com:9001');

            expect(isInternalURL(externalURL, baseURL)).toBe(false);
        });

        it('should return false on different subpaths', () => {
            const baseURL = new URL('http://mattermost.com/sub/path/');
            const externalURL = new URL('http://mattermost.com/different/sub/path');

            expect(isInternalURL(externalURL, baseURL)).toBe(false);
        });

        it('should return true if matching', () => {
            const baseURL = new URL('http://mattermost.com/');
            const externalURL = new URL('http://mattermost.com');

            expect(isInternalURL(externalURL, baseURL)).toBe(true);
        });

        it('should return true if matching with subpath', () => {
            const baseURL = new URL('http://mattermost.com/sub/path/');
            const externalURL = new URL('http://mattermost.com/sub/path');

            expect(isInternalURL(externalURL, baseURL)).toBe(true);
        });

        it('should return true if subpath of', () => {
            const baseURL = new URL('http://mattermost.com/');
            const externalURL = new URL('http://mattermost.com/sub/path');

            expect(isInternalURL(externalURL, baseURL)).toBe(true);
        });

        it('same host, different URL scheme, with ignore scheme', () => {
            const url1 = new URL('http://server-1.com');
            const url2 = new URL('mattermost://server-1.com');
            expect(isInternalURL(url1, url2, true)).toBe(true);
        });

        it('should return false for http target on an https server', () => {
            const baseURL = new URL('https://mattermost.com/');
            const externalURL = new URL('http://mattermost.com/plugins/x');

            expect(isInternalURL(externalURL, baseURL)).toBe(false);
        });

        it('should allow web socket protocol equivalent', () => {
            const baseURL = new URL('https://mattermost.com/');
            const externalURL = new URL('wss://mattermost.com/plugins/x');
            expect(isInternalURL(externalURL, baseURL, false, true)).toBe(true);
        });

        it('should not allow web socket protocol equivalent when security is different', () => {
            const baseURL = new URL('https://mattermost.com/');
            const externalURL = new URL('ws://mattermost.com/plugins/x');
            expect(isInternalURL(externalURL, baseURL, false, true)).toBe(false);
        });
    });
    describe('getInitialLoadURL', () => {
        it.each([
            {serverURL: 'https://example.com', prefillURL: 'example.com', expected: 'https://example.com/'},
            {serverURL: 'https://example.com', prefillURL: 'example.com/', expected: 'https://example.com/'},
            {serverURL: 'https://example.com', prefillURL: 'example.com?x=1', expected: 'https://example.com/?x=1'},
            {serverURL: 'https://community.mattermost.com', prefillURL: 'community.mattermost.com/core/channels/release-desktop-apps', expected: 'https://community.mattermost.com/core/channels/release-desktop-apps'},
            {serverURL: 'https://community.mattermost.com', prefillURL: 'community.mattermost.com/core/pl/7tgnrd68xpgntqemxchgdfq8ka', expected: 'https://community.mattermost.com/core/pl/7tgnrd68xpgntqemxchgdfq8ka'},
            {serverURL: 'https://example.com', prefillURL: 'example.com/team/channels/x#section', expected: 'https://example.com/team/channels/x#section'},
            {serverURL: 'https://example.com/mattermost', prefillURL: 'example.com/mattermost', expected: 'https://example.com/mattermost'},
            {serverURL: 'https://example.com/mattermost/', prefillURL: 'example.com/mattermost/team/channels/x', expected: 'https://example.com/mattermost/team/channels/x'},
            {serverURL: 'https://example.com:8065', prefillURL: 'example.com:8065/team/channels/x', expected: 'https://example.com:8065/team/channels/x'},
            {serverURL: 'https://example.com:8065', prefillURL: 'example.com/team/channels/x', expected: 'https://example.com:8065/team/channels/x'},
            {serverURL: 'https://example.com', prefillURL: 'example.com:8065/team/channels/x', expected: 'https://example.com/team/channels/x'},
            {serverURL: 'https://[::1]:8065', prefillURL: '[::1]:8065/team/channels/x', expected: 'https://[::1]:8065/team/channels/x'},
            {serverURL: 'https://example.com', prefillURL: 'EXAMPLE.COM/team/channels/x', expected: 'https://example.com/team/channels/x'},
            {serverURL: 'http://example.com', prefillURL: 'example.com/team/channels/x', expected: 'http://example.com/team/channels/x'},
            {serverURL: 'https://example.com', prefillURL: 'other.example.com/team/channels/x', expected: 'https://example.com/team/channels/x'},
            {serverURL: 'https://example.com', prefillURL: 'other.example.com@example.com/x', expected: 'https://example.com/x'},
            {serverURL: 'https://example.com', prefillURL: 'example.com@other.example.com/x', expected: 'https://example.com/x'},
            {serverURL: 'https://example.com', prefillURL: 'example.com//other.example.com/x', expected: 'https://example.com/other.example.com/x'},
            {serverURL: 'https://example.com', prefillURL: 'example.com/\\other.example.com/x', expected: 'https://example.com/other.example.com/x'},
            {serverURL: 'https://example.com', prefillURL: 'example.com\\other.example.com/x', expected: 'https://example.com/other.example.com/x'},
            {serverURL: 'https://example.com', prefillURL: 'example.com/%2F%2Fother.example.com', expected: 'https://example.com/%2F%2Fother.example.com'},
            {serverURL: 'https://example.com', prefillURL: 'example.com/../..', expected: 'https://example.com/'},
        ])('should return $expected for server $serverURL and prefill $prefillURL', ({serverURL, prefillURL, expected}) => {
            expect(getInitialLoadURL(serverURL, prefillURL)?.toString()).toBe(expected);
        });

        it.each([
            {serverURL: 'https://example.com', prefillURL: ''},
            {serverURL: 'https://example.com', prefillURL: 'example.com/x%00'},
            {serverURL: 'https://example.com', prefillURL: `example.com/${'a'.repeat(MAX_URL_LENGTH)}`},
            {serverURL: 'not a url', prefillURL: 'example.com/x'},
            {serverURL: 'https://example.com/mattermost', prefillURL: 'example.com/team/channels/x'},
            {serverURL: 'https://example.com/mattermost', prefillURL: 'example.com/../other'},
            {serverURL: 'https://example.com/mattermost', prefillURL: 'example.com/mattermost/../other'},
            {serverURL: 'https://example.com/mattermost', prefillURL: 'example.com/mattermost/%2e%2e/other'},
            {serverURL: 'https://example.com/mattermost', prefillURL: 'example.com/MATTERMOST/x'},
        ])('should return undefined for server $serverURL and prefill $prefillURL', ({serverURL, prefillURL}) => {
            expect(getInitialLoadURL(serverURL, prefillURL)).toBeUndefined();
        });

        it.each([
            {serverURL: 'https://example.com/mattermost', prefillURL: 'example.com/mattermost-other/x'},
            {serverURL: 'https://example.com/mattermost', prefillURL: 'example.com/mattermostx'},
            {serverURL: 'https://example.com/mattermost/', prefillURL: 'example.com/mattermost-other/x'},
        ])('should not return a URL on a sibling path for server $serverURL and prefill $prefillURL', ({serverURL, prefillURL}) => {
            expect(getInitialLoadURL(serverURL, prefillURL)).toBeUndefined();
        });

        it.each([
            {deepLink: 'mattermost://example.com', serverURL: 'https://example.com', expected: 'https://example.com/'},
            {deepLink: 'mattermost://example.com?x=1', serverURL: 'https://example.com', expected: 'https://example.com/?x=1'},
            {deepLink: 'mattermost://community.mattermost.com/core/channels/release-desktop-apps', serverURL: 'https://community.mattermost.com', expected: 'https://community.mattermost.com/core/channels/release-desktop-apps'},
            {deepLink: 'mattermost://community.mattermost.com/core/pl/7tgnrd68xpgntqemxchgdfq8ka', serverURL: 'https://community.mattermost.com', expected: 'https://community.mattermost.com/core/pl/7tgnrd68xpgntqemxchgdfq8ka'},
            {deepLink: 'mattermost://example.com:8065/team/channels/x?y=2', serverURL: 'http://example.com:8065', expected: 'http://example.com:8065/team/channels/x?y=2'},
        ])('should return $expected for deep link $deepLink added as server $serverURL', ({deepLink, serverURL, expected}) => {
            const parsedDeepLink = parseURL(deepLink);
            const prefillURL = `${parsedDeepLink.host}${parsedDeepLink.pathname}${parsedDeepLink.search}`;

            expect(getInitialLoadURL(serverURL, prefillURL)?.toString()).toBe(expected);
        });
    });
    describe('isTrustedURL', () => {
        it('base urls', () => {
            const url1 = new URL('http://server-1.com');
            const url2 = new URL('http://server-1.com');
            expect(isTrustedURL(url1, url2)).toBe(true);
        });

        it('different urls', () => {
            const url1 = new URL('http://server-1.com');
            const url2 = new URL('http://server-2.com');
            expect(isTrustedURL(url1, url2)).toBe(false);
        });

        it('same host, different subpath', () => {
            const url1 = new URL('http://server-1.com/subpath');
            const url2 = new URL('http://server-1.com');
            expect(isTrustedURL(url1, url2)).toBe(true);
        });

        it('same host and subpath', () => {
            const url1 = new URL('http://server-1.com/subpath');
            const url2 = new URL('http://server-1.com/subpath');
            expect(isTrustedURL(url1, url2)).toBe(true);
        });

        it('same host, different URL scheme', () => {
            const url1 = new URL('http://server-1.com');
            const url2 = new URL('mattermost://server-1.com');
            expect(isTrustedURL(url1, url2)).toBe(false);
        });

        it('same host, different ports', () => {
            const url1 = new URL('http://server-1.com:8080');
            const url2 = new URL('http://server-1.com');
            expect(isTrustedURL(url1, url2)).toBe(false);
        });
    });

    describe('isUrlType', () => {
        const serverURL = new URL('http://mattermost.com');
        const urlType = 'url-type';

        it('should identify base url', () => {
            const adminURL = new URL(`http://mattermost.com/${urlType}`);
            expect(isUrlType('url-type', serverURL, adminURL)).toBe(true);
        });

        it('should identify url of correct type', () => {
            const adminURL = new URL(`http://mattermost.com/${urlType}/some/path`);
            expect(isUrlType('url-type', serverURL, adminURL)).toBe(true);
        });

        it('should not identify other url', () => {
            const adminURL = new URL('http://mattermost.com/some/other/path');
            expect(isUrlType('url-type', serverURL, adminURL)).toBe(false);
        });
    });

    describe('isCallsPopOutURL', () => {
        it('should match correct URL', () => {
            expect(isCallsPopOutURL(
                new URL('http://example.org'),
                new URL('http://example.org/team/com.mattermost.calls/expanded/callid'),
                'callid',
            )).toBe(true);
        });

        it('should match with subpath', () => {
            expect(isCallsPopOutURL(
                new URL('http://example.org/subpath'),
                new URL('http://example.org/subpath/team/com.mattermost.calls/expanded/callid'),
                'callid',
            )).toBe(true);
        });

        it('should match with teamname with dash', () => {
            expect(isCallsPopOutURL(
                new URL('http://example.org'),
                new URL('http://example.org/team-name/com.mattermost.calls/expanded/callid'),
                'callid',
            )).toBe(true);
        });

        it('should not match with invalid team name', () => {
            expect(isCallsPopOutURL(
                new URL('http://example.org'),
                new URL('http://example.org/invalid$team/com.mattermost.calls/expanded/othercallid'),
                'callid',
            )).toBe(false);
        });

        it('should not match with incorrect callid', () => {
            expect(isCallsPopOutURL(
                new URL('http://example.org'),
                new URL('http://example.org/team/com.mattermost.calls/expanded/othercallid'),
                'callid',
            )).toBe(false);
        });

        it('should not match with incorrect origin', () => {
            expect(isCallsPopOutURL(
                new URL('http://example.com'),
                new URL('http://example.org/team/com.mattermost.calls/expanded/callid'),
                'callid',
            )).toBe(false);
        });

        it('should default to com.mattermost.calls when no plugin ID is given', () => {
            expect(isCallsPopOutURL(
                new URL('http://example.org'),
                new URL('http://example.org/team/com.mattermost.calls/expanded/callid'),
                'callid',
            )).toBe(true);
            expect(isCallsPopOutURL(
                new URL('http://example.org'),
                new URL('http://example.org/team/com.mattermost.calls_v2/expanded/callid'),
                'callid',
            )).toBe(false);
        });

        it('should match a non-default plugin ID on a server with a subpath', () => {
            expect(isCallsPopOutURL(
                new URL('http://example.org/subpath'),
                new URL('http://example.org/subpath/team/com.mattermost.calls_v2/expanded/callid'),
                'callid',
                'com.mattermost.calls_v2',
            )).toBe(true);
            expect(isCallsPopOutURL(
                new URL('http://example.org/subpath'),
                new URL('http://example.org/team/com.mattermost.calls_v2/expanded/callid'),
                'callid',
                'com.mattermost.calls_v2',
            )).toBe(false);
        });

        it('should only match the given plugin ID', () => {
            expect(isCallsPopOutURL(
                new URL('http://example.org'),
                new URL('http://example.org/team/com.mattermost.calls_v2/expanded/callid'),
                'callid',
                'com.mattermost.calls_v2',
            )).toBe(true);
            expect(isCallsPopOutURL(
                new URL('http://example.org'),
                new URL('http://example.org/team/com.mattermost.calls/expanded/callid'),
                'callid',
                'com.mattermost.calls_v2',
            )).toBe(false);
        });

        it('should match with regex path embedded', () => {
            expect(isCallsPopOutURL(
                new URL('http://example.com/path(a+)+'),
                new URL('http://example.org//path\\(a\\+\\)\\+/team/com.mattermost.calls/expanded/callid'),
                'callid',
            )).toBe(false);
        });
    });
});
