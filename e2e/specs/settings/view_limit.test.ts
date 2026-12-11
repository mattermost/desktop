// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import * as path from 'path';

import {test, expect} from '../../fixtures/index';
import {readConfigValue} from '../../helpers/settingsConfig';
import {openSettingsWindow} from '../../helpers/settingsWindow';

test(
    'clearing the view limit saves no limit',
    {tag: ['@P2', '@all']},
    async ({electronApp}, testInfo) => {
        const configFilePath = path.join(testInfo.outputDir, 'userdata', 'config.json');
        expect(readConfigValue<number>(configFilePath, 'viewLimit')).toBe(15);

        const settingsWindow = await openSettingsWindow(electronApp);
        await settingsWindow.click('#settingCategoryButton-general');
        const viewLimitInput = settingsWindow.locator('#numberSetting_viewLimit');
        await viewLimitInput.scrollIntoViewIfNeeded();

        await viewLimitInput.fill('');
        await settingsWindow.waitForSelector('.SettingsModal__saving :text("Changes saved")', {timeout: 15_000});

        expect(readConfigValue<number | null>(configFilePath, 'viewLimit')).toBeNull();
        const limitState = await electronApp.evaluate(() => {
            const refs = (global as any).__e2eTestRefs;
            return {viewLimit: refs.Config.viewLimit, isViewLimitReached: refs.ViewManager.isViewLimitReached()};
        });
        expect(limitState).toEqual({viewLimit: null, isViewLimitReached: false});
    },
);
