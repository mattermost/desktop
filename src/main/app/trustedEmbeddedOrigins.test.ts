// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {isOriginTrustedForServer} from './trustedEmbeddedOrigins';

describe('isOriginTrustedForServer', () => {
    it('allows a canonical HTTP(S) origin present in trustedEmbeddedOrigins', () => {
        const server = {trustedEmbeddedOrigins: ['https://docs.example.com']};
        expect(isOriginTrustedForServer(server, 'https://docs.example.com/editor?doc=1')).toBe(true);
    });

    it('blocks an origin not listed in trustedEmbeddedOrigins', () => {
        const server = {trustedEmbeddedOrigins: ['https://docs.example.com']};
        expect(isOriginTrustedForServer(server, 'https://other.example.com/frame')).toBe(false);
    });

    it('scopes trusted origins to the owning server for local or private URLs', () => {
        const workServer = {trustedEmbeddedOrigins: ['http://127.0.0.1:8080']};
        const personalServer = {trustedEmbeddedOrigins: []};

        expect(isOriginTrustedForServer(workServer, 'http://127.0.0.1:8080/editor')).toBe(true);
        expect(isOriginTrustedForServer(personalServer, 'http://127.0.0.1:8080/editor')).toBe(false);
    });

    it('blocks invalid, empty, or opaque origins', () => {
        const server = {trustedEmbeddedOrigins: ['https://docs.example.com', 'null']};
        expect(isOriginTrustedForServer(server, 'file:///home/user/doc.html')).toBe(false);
        expect(isOriginTrustedForServer(server, 'not-a-url')).toBe(false);
        expect(isOriginTrustedForServer(undefined, 'https://docs.example.com')).toBe(false);
    });
});
