// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

export const WEBSOCKET_CLOSE_SESSION_EXPIRED = 4002;

export const DEFAULT_SIGN_IN_PROMPT_MESSAGE = 'Unable to sign in. Please sign in again or contact your administrator.';

export const KNOWN_SIGN_IN_REFUSAL_IDS = new Set([
    'api.user.login.provider_not_allowed.app_error',
    'api.user.login.condition_refused.app_error',
    'api.user.login.mfa_method_missing.app_error',
    'api.user.login.client_not_allowed.app_error',
    'api.user.login.session_limit_reached.app_error',
    'api.user.login.emergency.not_allowed.app_error',
    'app.authentication_policy.evaluate.app_error',
    'app.authentication_policy.second_step_owed.app_error',
    'api.channel.channel_access.stronger_sign_in_required.app_error',
]);

export type SignInRefusalResult = {
    isKnownRefusal: boolean;
    errorId?: string;
    message: string;
    shouldPromptSignIn: boolean;
};

type RefusalLike = {
    server_error_id?: unknown;
    id?: unknown;
    message?: unknown;
    details?: unknown;
};

function extractErrorId(error: unknown, depth = 0): string | undefined {
    if (!error || typeof error !== 'object' || depth > 2) {
        return undefined;
    }

    const candidate = error as RefusalLike;
    if (typeof candidate.server_error_id === 'string' && candidate.server_error_id.trim()) {
        return candidate.server_error_id.trim();
    }
    if (typeof candidate.id === 'string' && candidate.id.trim()) {
        return candidate.id.trim();
    }
    if (candidate.details) {
        return extractErrorId(candidate.details, depth + 1);
    }

    return undefined;
}

function extractMessage(error: unknown): string | undefined {
    if (typeof error === 'string' && error.trim()) {
        return error.trim();
    }
    if (error && typeof error === 'object') {
        const candidate = error as RefusalLike;
        if (typeof candidate.message === 'string' && candidate.message.trim()) {
            return candidate.message.trim();
        }
    }

    return undefined;
}

export function isSessionExpiredCloseCode(closeCode: unknown, multiAuthPolicyEnabled: boolean): boolean {
    return multiAuthPolicyEnabled && closeCode === WEBSOCKET_CLOSE_SESSION_EXPIRED;
}

export function isKnownSignInRefusal(error: unknown): boolean {
    const errorId = extractErrorId(error);
    return Boolean(errorId && KNOWN_SIGN_IN_REFUSAL_IDS.has(errorId));
}

export function formatSignInRefusal(
    error: unknown,
    multiAuthPolicyEnabled: boolean,
    fallbackMessage = DEFAULT_SIGN_IN_PROMPT_MESSAGE,
): SignInRefusalResult | null {
    if (!multiAuthPolicyEnabled) {
        return null;
    }

    const errorId = extractErrorId(error);
    const rawMessage = extractMessage(error);
    const isKnown = Boolean(errorId && KNOWN_SIGN_IN_REFUSAL_IDS.has(errorId));

    if (isKnown) {
        return {
            isKnownRefusal: true,
            errorId,
            message: rawMessage || fallbackMessage,
            shouldPromptSignIn: true,
        };
    }

    return {
        isKnownRefusal: false,
        errorId,
        message: fallbackMessage,
        shouldPromptSignIn: true,
    };
}
