// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {isHttpsUri, isHttpUri, isUri} from 'valid-url';

import buildConfig from 'common/config/buildConfig';
import {MAX_URL_LENGTH, WEBSOCKET_PROTOCOL_EQUIVALENTS} from 'common/constants';
import {nonTeamUrlPaths, CALLS_PLUGIN_ID} from 'common/utils/constants';

export const getFormattedPathName = (pn: string) => (pn.endsWith('/') ? pn : `${pn}/`);
export const parseURL = (inputURL: string | URL) => {
    if (inputURL instanceof URL) {
        return inputURL;
    }
    const inputURLBytes = new TextEncoder().encode(inputURL).length;
    if (inputURLBytes > MAX_URL_LENGTH) {
        return undefined;
    }
    if (inputURL.includes('\0') || inputURL.toLowerCase().includes('%00')) {
        return undefined;
    }
    try {
        return new URL(inputURL.replace(/([^:/]\/)\/+/g, '$1'));
    } catch (e) {
        return undefined;
    }
};

export const normalizeServerURL = (inputURL: string | URL): string | undefined => {
    const parsed = parseURL(inputURL);
    if (!parsed) {
        return undefined;
    }

    return `${parsed.origin.toLowerCase()}${getFormattedPathName(parsed.pathname)}`;
};

/**
 * URL form checks
 */

export const isServerHostname = (hostname?: string) => {
    if (!hostname) {
        return false;
    }

    return !hostname.startsWith('.') && !(/[,;*\s]/).test(hostname);
};

export const isValidURL = (testURL: string) => {
    if (!(isHttpUri(testURL) || isHttpsUri(testURL))) {
        return false;
    }

    const parsedURL = parseURL(testURL);
    if (!parsedURL) {
        return false;
    }

    return isServerHostname(parsedURL.hostname);
};
export const isValidURI = (testURL: string) => Boolean(isUri(testURL));

export function isHttpLink(link: string | undefined): link is string {
    if (!link) {
        return false;
    }

    const url = parseURL(link);

    if (!url) {
        return false;
    }

    return url.protocol === 'http:' || url.protocol === 'https:';
}

// isInternalURL determines if the target url is internal to the application.
// - currentURL is the current url inside the webview
export const isInternalURL = (targetURL: URL, currentURL: URL, ignoreScheme = false, allowWebSocketProtocol = false) => {
    if (targetURL.host !== currentURL.host) {
        return false;
    }

    if (!ignoreScheme && targetURL.protocol !== currentURL.protocol && (!allowWebSocketProtocol || WEBSOCKET_PROTOCOL_EQUIVALENTS[targetURL.protocol] !== currentURL.protocol)) {
        return false;
    }

    if (!equalUrlsWithSubpath(targetURL, currentURL, ignoreScheme) && !(targetURL.pathname || '/').startsWith(currentURL.pathname)) {
        return false;
    }

    return true;
};

export const isURLWithinServer = (targetURL: URL, serverURL: URL) => {
    return isInternalURL(targetURL, serverURL) &&
        getFormattedPathName(targetURL.pathname).startsWith(getFormattedPathName(serverURL.pathname));
};

// prefillURL is a scheme-less URL (host + path + search) taken from a deep link
export const getInitialLoadURL = (serverURL: URL | string, prefillURL: string) => {
    const parsedServerURL = parseURL(serverURL);
    const parsedPrefillURL = parseURL(`https://${prefillURL}`);
    if (!parsedServerURL || !parsedPrefillURL) {
        return undefined;
    }

    const initialLoadURL = parseURL(`${parsedServerURL.origin}${parsedPrefillURL.pathname || '/'}${parsedPrefillURL.search}${parsedPrefillURL.hash}`);
    if (!initialLoadURL || !isURLWithinServer(initialLoadURL, parsedServerURL)) {
        return undefined;
    }
    return initialLoadURL;
};

export const isTrustedURL = (url: URL, rootURL: URL) => {
    const parsedURL = parseURL(url);
    const rootParsedURL = parseURL(rootURL);
    if (!parsedURL || !rootParsedURL) {
        return false;
    }
    return (getFormattedPathName(rootParsedURL.pathname) !== '/' && equalUrlsWithSubpath(rootParsedURL, parsedURL)) ||
        (getFormattedPathName(rootParsedURL.pathname) === '/' && equalUrlsIgnoringSubpath(rootParsedURL, parsedURL));
};

export const isUrlType = (urlType: string, serverURL: URL, inputURL: URL) => {
    if (!isInternalURL(inputURL, serverURL)) {
        return false;
    }
    return (getFormattedPathName(inputURL.pathname).startsWith(`${getFormattedPathName(serverURL.pathname)}${urlType}/`) ||
    getFormattedPathName(inputURL.pathname).startsWith(`/${urlType}/`));
};

export const isLoginUrl = (serverURL: URL, inputURL: URL) => isUrlType('login', serverURL, inputURL);
export const isHelpUrl = (serverURL: URL, inputURL: URL) => isUrlType('help', serverURL, inputURL);
export const isImageProxyUrl = (serverURL: URL, inputURL: URL) => isUrlType('api/v4/image', serverURL, inputURL);
export const isPublicFilesUrl = (serverURL: URL, inputURL: URL) => isUrlType('files', serverURL, inputURL);
export const isAdminUrl = (serverURL: URL, inputURL: URL) => isUrlType('admin_console', serverURL, inputURL);
export const isPluginUrl = (serverURL: URL, inputURL: URL) => isUrlType('plugins', serverURL, inputURL);
export const isChannelExportUrl = (serverURL: URL, inputURL: URL) => isUrlType('plugins/com.mattermost.plugin-channel-export/api/v1/export', serverURL, inputURL);
export const isMagicLinkUrl = (serverURL: URL, inputURL: URL) => isUrlType('login/one_time_link', serverURL, inputURL);
export const isManagedResource = (serverURL: URL, inputURL: URL) => [...buildConfig.managedResources].some((testPath) => isUrlType(testPath, serverURL, inputURL));
export const isTeamUrl = (serverURL: URL, inputURL: URL, withApi?: boolean) => {
    if (!isInternalURL(inputURL, serverURL)) {
        return false;
    }

    const paths = [...buildConfig.managedResources, ...nonTeamUrlPaths];

    if (withApi) {
        paths.push('api');
    }
    return !(paths.some((testPath) => isUrlType(testPath, serverURL, inputURL)));
};

export const isCallsPopOutURL = (serverURL: URL, inputURL: URL, callID: string, pluginID = CALLS_PLUGIN_ID) => {
    const matches = inputURL.pathname.match(new RegExp(`^${escapeRegExp(getFormattedPathName(serverURL.pathname))}([A-Za-z0-9-_]+)/`, 'i'));
    if (matches?.length !== 2) {
        return false;
    }

    const teamName = matches[1];
    const subPath = `${teamName}/${pluginID}/expanded/${callID}`;

    return isUrlType(subPath, serverURL, inputURL);
};

/**
 * Helper functions
 */

// next two functions are defined to clarify intent
const equalUrlsWithSubpath = (url1: URL, url2: URL, ignoreScheme?: boolean) => {
    if (ignoreScheme) {
        return url1.host === url2.host && getFormattedPathName(url2.pathname).startsWith(getFormattedPathName(url1.pathname));
    }
    return url1.origin === url2.origin && getFormattedPathName(url2.pathname).startsWith(getFormattedPathName(url1.pathname));
};
const equalUrlsIgnoringSubpath = (url1: URL, url2: URL, ignoreScheme?: boolean) => {
    if (ignoreScheme) {
        return url1.host.toLowerCase() === url2.host.toLowerCase();
    }
    return url1.origin.toLowerCase() === url2.origin.toLowerCase();
};

// RegExp string escaping function, as recommended by
// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_Expressions#escaping
const escapeRegExp = (s: string) => {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // $& means the whole matched string
};
