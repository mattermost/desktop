// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

export type MessageDescriptor = {
    id: string;
    defaultMessage: string;
    description?: string;
};

// Marks descriptors for extraction, as react-intl's defineMessages does, for
// messages looked up at runtime by a key such as a permission name.
export function defineMessages(messages: Record<string, MessageDescriptor>): Partial<Record<string, MessageDescriptor>> {
    return messages;
}
