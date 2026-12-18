// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';
import type {IntlShape} from 'react-intl';
import {useIntl} from 'react-intl';

export default function withIntl<P extends {intl: IntlShape}>(Component: React.ComponentType<P>) {
    return function WithIntl(props: Omit<P, 'intl'>) {
        const intl = useIntl();
        return (
            <Component
                {...(props as P)}
                intl={intl}
            />
        );
    };
}
