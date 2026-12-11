// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {
    DEFAULT_SIGN_IN_PROMPT_MESSAGE,
    KNOWN_SIGN_IN_REFUSAL_IDS,
    WEBSOCKET_CLOSE_SESSION_EXPIRED,
    formatSignInRefusal,
    isKnownSignInRefusal,
    isSessionExpiredCloseCode,
} from './multiAuthPolicy';

describe('common/auth/multiAuthPolicy', () => {
    describe('isSessionExpiredCloseCode', () => {
        it('returns false when MultiAuthPolicy feature flag is off', () => {
            expect(isSessionExpiredCloseCode(WEBSOCKET_CLOSE_SESSION_EXPIRED, false)).toBe(false);
        });

        it('returns true only for close code 4002 when feature flag is on', () => {
            expect(isSessionExpiredCloseCode(WEBSOCKET_CLOSE_SESSION_EXPIRED, true)).toBe(true);
            expect(isSessionExpiredCloseCode(1000, true)).toBe(false);
            expect(isSessionExpiredCloseCode(4001, true)).toBe(false);
            expect(isSessionExpiredCloseCode('4002', true)).toBe(false);
            expect(isSessionExpiredCloseCode(undefined, true)).toBe(false);
        });
    });

    describe('isKnownSignInRefusal', () => {
        it.each(Array.from(KNOWN_SIGN_IN_REFUSAL_IDS))('recognizes %s via server_error_id', (id) => {
            expect(isKnownSignInRefusal({server_error_id: id})).toBe(true);
        });

        it('recognizes refusal via id and nested details', () => {
            expect(isKnownSignInRefusal({id: 'api.user.login.condition_refused.app_error'})).toBe(true);
            expect(isKnownSignInRefusal({details: {server_error_id: 'api.user.login.client_not_allowed.app_error'}})).toBe(true);
            expect(isKnownSignInRefusal({details: {details: {details: {id: 'api.user.login.client_not_allowed.app_error'}}}})).toBe(false);
        });

        it('returns false for unknown or malformed inputs', () => {
            expect(isKnownSignInRefusal({server_error_id: 'api.user.login.unknown.app_error'})).toBe(false);
            expect(isKnownSignInRefusal(null)).toBe(false);
            expect(isKnownSignInRefusal(undefined)).toBe(false);
            expect(isKnownSignInRefusal('plain string')).toBe(false);
        });
    });

    describe('formatSignInRefusal', () => {
        it('returns null when MultiAuthPolicy feature flag is off', () => {
            expect(formatSignInRefusal({
                server_error_id: 'api.user.login.session_limit_reached.app_error',
                message: 'Session limit reached.',
            }, false)).toBeNull();
        });

        it('returns unmasked server message for known refusal when flag is on', () => {
            expect(formatSignInRefusal({
                server_error_id: 'api.user.login.session_limit_reached.app_error',
                message: 'You have reached the maximum number of active sessions.',
            }, true)).toEqual({
                isKnownRefusal: true,
                errorId: 'api.user.login.session_limit_reached.app_error',
                message: 'You have reached the maximum number of active sessions.',
                shouldPromptSignIn: true,
            });
        });

        it('falls back to prompt message when known refusal has no message', () => {
            expect(formatSignInRefusal({
                id: 'api.user.login.provider_not_allowed.app_error',
                message: '   ',
            }, true)).toEqual({
                isKnownRefusal: true,
                errorId: 'api.user.login.provider_not_allowed.app_error',
                message: DEFAULT_SIGN_IN_PROMPT_MESSAGE,
                shouldPromptSignIn: true,
            });
        });

        it('returns a safe sign-in prompt for unknown refusals and malformed values without throwing', () => {
            expect(formatSignInRefusal({
                server_error_id: 'api.user.login.future_unknown.app_error',
                message: 'Some future refusal',
            }, true, 'Sign in again.')).toEqual({
                isKnownRefusal: false,
                errorId: 'api.user.login.future_unknown.app_error',
                message: 'Sign in again.',
                shouldPromptSignIn: true,
            });

            expect(formatSignInRefusal(null, true)).toEqual({
                isKnownRefusal: false,
                errorId: undefined,
                message: DEFAULT_SIGN_IN_PROMPT_MESSAGE,
                shouldPromptSignIn: true,
            });

            expect(formatSignInRefusal('raw refusal text', true)).toEqual({
                isKnownRefusal: false,
                errorId: undefined,
                message: DEFAULT_SIGN_IN_PROMPT_MESSAGE,
                shouldPromptSignIn: true,
            });
        });
    });
});
