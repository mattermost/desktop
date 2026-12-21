// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import * as path from 'path';

import type {ElectronApplication, Page, TestInfo} from '@playwright/test';

import {test, expect} from '../../fixtures/index';
import {readConfigValue} from '../../helpers/settingsConfig';
import {openSettingsWindow} from '../../helpers/settingsWindow';

async function openViewLimitSetting(electronApp: ElectronApplication) {
    const settingsWindow = await openSettingsWindow(electronApp);
    await settingsWindow.click('#settingCategoryButton-general');
    const viewLimitInput = settingsWindow.locator('#numberSetting_viewLimit');
    await viewLimitInput.scrollIntoViewIfNeeded();
    return {settingsWindow, viewLimitInput};
}

function configFilePath(testInfo: TestInfo) {
    return path.join(testInfo.outputDir, 'userdata', 'config.json');
}

async function expectSavedViewLimit(testInfo: TestInfo, expected: number) {
    await expect.poll(() => readConfigValue<number>(configFilePath(testInfo), 'viewLimit'), {timeout: 15_000}).toBe(expected);
}

async function expectNoLimit(electronApp: ElectronApplication) {
    const limitState = await electronApp.evaluate(() => {
        const refs = (global as any).__e2eTestRefs;
        return {viewLimit: refs.Config.viewLimit, isViewLimitReached: refs.ViewManager.isViewLimitReached()};
    });
    expect(limitState).toEqual({viewLimit: 0, isViewLimitReached: false});
}

async function blur(settingsWindow: Page) {
    await settingsWindow.click('.NumberSetting__heading');
}

test(
    'clearing the view limit saves no limit',
    {tag: ['@P2', '@all']},
    async ({electronApp}, testInfo) => {
        expect(readConfigValue<number>(configFilePath(testInfo), 'viewLimit')).toBe(15);

        const {settingsWindow, viewLimitInput} = await openViewLimitSetting(electronApp);

        await viewLimitInput.fill('');
        await settingsWindow.waitForSelector('.SettingsModal__saving :text("Changes saved")', {timeout: 15_000});

        expect(readConfigValue<number>(configFilePath(testInfo), 'viewLimit')).toBe(0);
        await expectNoLimit(electronApp);
    },
);

test(
    'typing 0 in the view limit saves no limit',
    {tag: ['@P2', '@all']},
    async ({electronApp}, testInfo) => {
        const {settingsWindow, viewLimitInput} = await openViewLimitSetting(electronApp);

        await viewLimitInput.fill('');
        await viewLimitInput.pressSequentially('0');
        await expect(viewLimitInput).toHaveValue('0');
        await blur(settingsWindow);

        await expect(viewLimitInput).toHaveValue('0');
        await expectSavedViewLimit(testInfo, 0);
        await expectNoLimit(electronApp);
    },
);

test(
    'the view limit is not clamped while typing',
    {tag: ['@P2', '@all']},
    async ({electronApp}, testInfo) => {
        const {viewLimitInput} = await openViewLimitSetting(electronApp);

        await viewLimitInput.fill('');
        await viewLimitInput.pressSequentially('12');

        await expect(viewLimitInput).toHaveValue('12');
        await expectSavedViewLimit(testInfo, 12);
    },
);

test(
    'a view limit below the number of servers is saved as the minimum without a blur',
    {tag: ['@P2', '@all']},
    async ({electronApp}, testInfo) => {
        const {viewLimitInput} = await openViewLimitSetting(electronApp);

        await viewLimitInput.fill('');
        await expectSavedViewLimit(testInfo, 0);
        await viewLimitInput.pressSequentially('1');

        await expect(viewLimitInput).toHaveValue('1');
        await expectSavedViewLimit(testInfo, 2);
    },
);

test(
    'a fractional view limit is not saved',
    {tag: ['@P2', '@all']},
    async ({electronApp}, testInfo) => {
        const {settingsWindow, viewLimitInput} = await openViewLimitSetting(electronApp);

        await viewLimitInput.fill('0.5');
        await blur(settingsWindow);

        await expect(viewLimitInput).toHaveValue('15');
        expect(readConfigValue<number>(configFilePath(testInfo), 'viewLimit')).toBe(15);
    },
);

test(
    'a view limit below the number of servers is raised to the minimum on blur',
    {tag: ['@P2', '@all']},
    async ({electronApp}, testInfo) => {
        const {settingsWindow, viewLimitInput} = await openViewLimitSetting(electronApp);

        await viewLimitInput.fill('');
        await viewLimitInput.pressSequentially('1');
        await expect(viewLimitInput).toHaveValue('1');

        await blur(settingsWindow);

        await expect(viewLimitInput).toHaveValue('2');
        await expectSavedViewLimit(testInfo, 2);
    },
);
