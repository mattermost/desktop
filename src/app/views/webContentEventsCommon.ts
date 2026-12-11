// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
import path from 'path';

import type {Event, WebContentsConsoleMessageEventParams, WebContentsWillFrameNavigateEventParams} from 'electron';

import MessageModal from 'app/mainWindow/modals/messageModal';
import {MATTERMOST_PROTOCOL} from 'common/constants';
import type {Logger} from 'common/log';
import {getLevel} from 'common/log';
import {parseURL} from 'common/utils/url';
import {localizeMessage} from 'main/i18nManager';

export function showInvalidLinkModal() {
    MessageModal.showErrorModal(
        localizeMessage({id: 'main.webContentEvents.invalidLinkTitle', defaultMessage: 'Invalid Link'}),
        localizeMessage(
            {id: 'main.webContentEvents.invalidLinkDescription', defaultMessage: 'The link you clicked appears to be malformed and cannot be opened. Please check the URL for errors before trying again.'},
        ),
    );
}

export const generateHandleConsoleMessage = (log: Logger) => (event: Event<WebContentsConsoleMessageEventParams>) => {
    const wcLog = log.withPrefix('renderer');
    let logFn = wcLog.debug;
    switch (event.level) {
    case 'error':
        logFn = wcLog.error;
        break;
    case 'warning':
        logFn = wcLog.warn;
        break;
    }

    // Only include line entries if we're debugging
    const entries = [sanitizeMessage(event.sourceId, event.message)];
    if (['debug', 'silly'].includes(getLevel())) {
        entries.push(sanitizeMessage(event.sourceId, `(${path.basename(event.sourceId)}:${event.lineNumber})`));
    }

    logFn(...entries);
};

function sanitizeMessage(sourceURL: string, message: string) {
    const parsedURL = parseURL(sourceURL);
    if (!parsedURL) {
        return message;
    }
    return message.replace(parsedURL.host, '<host>');
}

export function isCustomProtocol(url: URL) {
    return url.protocol !== 'http:' && url.protocol !== 'https:' && url.protocol !== `${MATTERMOST_PROTOCOL}:`;
}

// Subframes only guard against custom protocols launching external handlers; loopback/private
// access is handled by the session request filter (main/security/localNetworkAccess). Allowing
// http(s) here keeps ordinary embeds (YouTube, plugin iframes) working.
const ALLOWED_SUBFRAME_PROTOCOLS = new Set(['http:', 'https:']);

// Protocol-less document URLs for programmatic and srcdoc iframes.
const ALLOWED_SUBFRAME_URLS = new Set(['about:blank', 'about:srcdoc']);

// ID for Chromium's built-in PDF viewer extension, which Electron uses to show inline PDFs.
// The ID is fixed and will therefore only allow this PDF viewer and not all chrome-extension:// URLs.
const ALLOWED_PDF_EXTENSION_ID = 'mhjfbmdgcfjbbpaeojofohoefgiehjai';

export function isAllowedSubframeNavigation(rawURL?: string): boolean {
    if (!rawURL || ALLOWED_SUBFRAME_URLS.has(rawURL)) {
        return true;
    }

    const parsedURL = parseURL(rawURL);
    if (!parsedURL) {
        return false;
    }

    if (parsedURL.protocol === 'chrome-extension:' && parsedURL.host === ALLOWED_PDF_EXTENSION_ID) {
        return true;
    }

    return ALLOWED_SUBFRAME_PROTOCOLS.has(parsedURL.protocol);
}

export function isMattermostProtocol(url: URL) {
    return url.protocol === `${MATTERMOST_PROTOCOL}:`;
}

export const generateWillFrameNavigate = (log: Logger) => (event: Event<WebContentsWillFrameNavigateEventParams>) => {
    // will-frame-navigate also fires for the main frame; defer that to will-navigate
    // so the policy (and any protocol dialog) does not run twice.
    if (event.isMainFrame) {
        return;
    }

    if (isAllowedSubframeNavigation(event.url)) {
        return;
    }

    log.debug('Prevented subframe from navigating to a blocked protocol');
    event.preventDefault();
};
