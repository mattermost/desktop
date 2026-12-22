// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

export function isOriginTrustedForServer(
    server: {trustedEmbeddedOrigins?: string[]} | undefined,
    targetUrl: string,
): boolean {
    const trustedOrigins = server?.trustedEmbeddedOrigins;
    if (!Array.isArray(trustedOrigins) || trustedOrigins.length === 0) {
        return false;
    }

    try {
        const parsed = new URL(targetUrl);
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
}
