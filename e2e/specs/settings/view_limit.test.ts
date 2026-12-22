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

async function expectNotSaved(settingsWindow: Page, message: string) {
    await settingsWindow.waitForSelector('.SettingsModal__saving :text("Changes not saved")', {timeout: 15_000});
    await expect(settingsWindow.locator('#numberSettingError_viewLimit')).toContainText(message);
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
        const {viewLimitInput} = await openViewLimitSetting(electronApp);

        await viewLimitInput.fill('');
        await viewLimitInput.pressSequentially('0');
        await expect(viewLimitInput).toHaveValue('0');
        await expectSavedViewLimit(testInfo, 0);
        await expectNoLimit(electronApp);

        await viewLimitInput.blur();
        await expect(viewLimitInput).toHaveValue('');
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
    'a view limit below the number of open views is not saved and shows why',
    {tag: ['@P2', '@all']},
    async ({electronApp}, testInfo) => {
        const viewCount = await electronApp.evaluate(() => (global as any).__e2eTestRefs.ViewManager.getViewCount());
        expect(viewCount).toBeGreaterThan(1);

        const {settingsWindow, viewLimitInput} = await openViewLimitSetting(electronApp);

        await viewLimitInput.fill('1');
        await expectNotSaved(settingsWindow, `Enter at least ${viewCount}, the number of tabs and windows open now.`);

        await expect(viewLimitInput).toHaveValue('1');
        expect(readConfigValue<number>(configFilePath(testInfo), 'viewLimit')).toBe(15);
    },
);

test(
    'a fractional view limit is not saved and shows why',
    {tag: ['@P2', '@all']},
    async ({electronApp}, testInfo) => {
        const {settingsWindow, viewLimitInput} = await openViewLimitSetting(electronApp);

        await viewLimitInput.fill('0.5');
        await expectNotSaved(settingsWindow, 'Enter a whole number');

        expect(readConfigValue<number>(configFilePath(testInfo), 'viewLimit')).toBe(15);
    },
);

test(
    'fixing an invalid view limit saves it and clears the error',
    {tag: ['@P2', '@all']},
    async ({electronApp}, testInfo) => {
        const {settingsWindow, viewLimitInput} = await openViewLimitSetting(electronApp);

        await viewLimitInput.fill('1');
        await expectNotSaved(settingsWindow, 'Enter at least');

        await viewLimitInput.fill('12');
        await settingsWindow.waitForSelector('.SettingsModal__saving :text("Changes saved")', {timeout: 15_000});

        await expect(settingsWindow.locator('#numberSettingError_viewLimit')).toHaveCount(0);
        expect(readConfigValue<number>(configFilePath(testInfo), 'viewLimit')).toBe(12);
    },
);

test(
    'a view limit typed right before closing settings is still saved',
    {tag: ['@P2', '@all']},
    async ({electronApp}, testInfo) => {
        const {settingsWindow, viewLimitInput} = await openViewLimitSetting(electronApp);

        // Freeze the save debounce so only the save sent on close can persist the value.
        await settingsWindow.clock.install();
        await settingsWindow.clock.pauseAt(Date.now() + 1000);
        await viewLimitInput.fill('12');
        await settingsWindow.keyboard.press('Escape');
        await settingsWindow.waitForEvent('close', {timeout: 15_000});

        await expectSavedViewLimit(testInfo, 12);
    },
);

test(
    'invalid number text does not change the view limit',
    {tag: ['@P2', '@all']},
    async ({electronApp}, testInfo) => {
        const {settingsWindow, viewLimitInput} = await openViewLimitSetting(electronApp);

        await viewLimitInput.focus();
        await viewLimitInput.press('End');
        await viewLimitInput.press('e');
        expect(await viewLimitInput.evaluate((input: HTMLInputElement) => input.validity.badInput)).toBe(true);

        // A later save is sent in the same queue, so once it lands any save from the invalid text has too.
        await settingsWindow.click('#CheckSetting_themeSyncing .CheckSetting__checkbox');
        await settingsWindow.waitForSelector('.SettingsModal__saving :text("Changes saved")', {timeout: 15_000});

        expect(readConfigValue<number>(configFilePath(testInfo), 'viewLimit')).toBe(15);
    },
);
