// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import i18nManager, {I18nManager, localizeMessage} from 'main/i18nManager';

import {app, webContents} from 'electron';

jest.mock('electron', () => ({
    app: {
        getLocale: jest.fn(),
        getLocaleCountryCode: jest.fn(),
    },
    ipcMain: {
        handle: jest.fn(),
    },
    webContents: {
        getAllWebContents: jest.fn(() => []),
    },
}));

jest.mock('electron-log', () => ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
}));

describe('main/i18nManager', () => {
    it('should default to English', () => {
        const i18n = new I18nManager();
        expect(i18n.currentLanguage.value).toBe('en');
    });

    it('should set locale only if available', () => {
        const i18n = new I18nManager();

        expect(i18n.setLocale('fr')).toBe(true);
        expect(i18n.currentLanguage.value).toBe('fr');
        expect(i18n.setLocale('zz')).toBe(false);
        expect(i18n.currentLanguage.value).toBe('fr');
    });
});

describe('main/i18nManager/useConfiguredLanguage', () => {
    const internal = {getURL: () => 'mattermost-desktop://renderer/settings.html', send: jest.fn()};
    const server = {getURL: () => 'https://mattermost.example.com/', send: jest.fn()};

    beforeEach(() => {
        jest.clearAllMocks();
        webContents.getAllWebContents.mockReturnValue([internal, server]);
        app.getLocale.mockReturnValue('zz');
        app.getLocaleCountryCode.mockReturnValue('zz');
    });

    it('should show the chosen language and tell only the app\'s own windows', () => {
        const i18n = new I18nManager();

        expect(i18n.useConfiguredLanguage('fr')).toBe(true);
        expect(i18n.currentLanguage.value).toBe('fr');
        expect(internal.send).toHaveBeenCalledWith('language-changed');
        expect(server.send).not.toHaveBeenCalled();
    });

    it('should tell no one when the language stays the same', () => {
        const i18n = new I18nManager();
        i18n.useConfiguredLanguage('fr');
        internal.send.mockClear();

        expect(i18n.useConfiguredLanguage('fr')).toBe(false);
        expect(internal.send).not.toHaveBeenCalled();
    });

    it('should go back to the system language when the choice is cleared', () => {
        const i18n = new I18nManager();
        i18n.useConfiguredLanguage('fr');
        app.getLocale.mockReturnValue('de');

        expect(i18n.useConfiguredLanguage('')).toBe(true);
        expect(i18n.currentLanguage.value).toBe('de');
    });

    it('should fall back to English when neither is available', () => {
        const i18n = new I18nManager();
        i18n.useConfiguredLanguage('fr');

        expect(i18n.useConfiguredLanguage(undefined)).toBe(true);
        expect(i18n.currentLanguage.value).toBe('en');
    });
});

describe('main/i18nManager/localizeMessage', () => {
    i18nManager.currentLanguage = {
        url: {
            simple_key: 'simple_translation',
            simple_replace_key: 'simple_translation {key}',
            replace_two_key: '{replace} {replace_again}',
            nested_braces: '{{replace}}',
            multiple_same: '{replace} {replace} {key}',
        },
    };

    it('should get a simple translation', () => {
        expect(localizeMessage('simple_key', 'different_translation')).toBe('simple_translation');
    });

    it('should default if does not exist', () => {
        expect(localizeMessage('unsimple_key', 'different_translation')).toBe('different_translation');
    });

    it('should replace', () => {
        expect(localizeMessage('simple_replace_key', null, {key: 'replacement'})).toBe('simple_translation replacement');
    });

    it('should not replace if key is missing', () => {
        expect(localizeMessage('simple_replace_key', null, {})).toBe('simple_translation {key}');
    });

    it('should replace twice', () => {
        expect(localizeMessage('replace_two_key', null, {replace: 'replacement1', replace_again: 'replacement2'})).toBe('replacement1 replacement2');
    });

    it('should ignore nested braces', () => {
        expect(localizeMessage('nested_braces', null, {replace: 'replacement'})).toBe('{replacement}');
    });

    it('should replace multiple of the same', () => {
        expect(localizeMessage('multiple_same', null, {replace: 'replacement', key: 'key1'})).toBe('replacement replacement key1');
    });
});
