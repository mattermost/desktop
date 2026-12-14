// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {createIntl} from 'react-intl';

import {Constants} from './constants';
import {prettyETA} from './utils';

jest.mock('pretty-bytes', () => jest.fn());

describe('renderer/utils', () => {
    describe('prettyETA', () => {
        const intl = createIntl({locale: 'en', messages: {}, onError: () => {}});

        it.each([
            [Constants.SECOND_MS, '1 sec remaining'],
            [30 * Constants.SECOND_MS, '30 secs remaining'],
            [Constants.MINUTE_MS, '1 min remaining'],
            [5 * Constants.MINUTE_MS, '5 mins remaining'],
            [Constants.HOUR_MS, '1 hour remaining'],
            [3 * Constants.HOUR_MS, '3 hours remaining'],
            [undefined, '0 secs remaining'],
        ])('should describe %p ms as %p', (ms, expected) => {
            expect(prettyETA(ms, intl)).toBe(expected);
        });

        it('should round to the nearest whole unit', () => {
            expect(prettyETA(89 * Constants.SECOND_MS, intl)).toBe('1 min remaining');
            expect(prettyETA(90 * Constants.SECOND_MS, intl)).toBe('2 mins remaining');
        });
    });
});
