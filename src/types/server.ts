// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {SAField} from 'types/sessionAttributes';

export type RemoteInfo = {
    serverVersion?: string;
    siteName?: string;
    siteURL?: string;
    licenseSku?: string;
    helpLink?: string;
    reportProblemLink?: string;
    hasFocalboard?: boolean;
    hasPlaybooks?: boolean;
    hasUserSurvey?: boolean;
    sessionAttributesEnabled?: boolean;
    sessionAttributesManifest?: SAField[];
    multiAuthPolicyEnabled?: boolean;
};

export type ClientConfig = {
    Version: string;
    SiteURL: string;
    SiteName: string;
    BuildBoards: string;
    HelpLink: string;
    ReportAProblemLink: string;
    FeatureFlagSessionAttributes: string;
    FeatureFlagMultiAuthPolicy?: string;
}

export type URLValidationResult = {
    status: string;
    validatedURL?: string;
    existingServerName?: string;
    serverVersion?: string;
    serverName?: string;
}

export type ErrorReason = {
    needsBasicAuth?: boolean;
    needsPreAuth?: boolean;
    needsClientCert?: boolean;
};

export type ServerTestResult = {
    data: RemoteInfo;
} | {
    error: Error & {
        errorReason?: ErrorReason;
    };
};
