// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
export type CallsWidgetWindowConfig = {
    callID: string;
    title: string;
    rootID: string;
    channelURL: string;
    pluginID: string;
}

export type CallsJoinCallMessage = Omit<CallsWidgetWindowConfig, 'pluginID'> & {
    pluginID?: string | null;
};
