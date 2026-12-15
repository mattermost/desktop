// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import i18nManager, {I18nManager, localizeMessage} from 'main/i18nManager';

import {app, webContents} from 'electron';
import en from '../../i18n/en.json';
import {languages, toMessages} from '../../i18n/i18n';
import {resolveLanguage, toIntlLocale} from '../../i18n/languages';
import {IntlMessageFormat} from 'intl-messageformat';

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

    it('should resolve system locales to a supported language', () => {
        const i18n = new I18nManager();

        expect(i18n.setLocale('pt-PT')).toBe(true);
        expect(i18n.currentLanguage.value).toBe('pt-PT');
        expect(i18n.setLocale('ar')).toBe(false);
        expect(i18n.currentLanguage.value).toBe('pt-PT');
    });
});

describe('i18n/languages', () => {
    it('should offer exactly the monorepo locales', () => {
        expect(Object.keys(languages).sort()).toEqual([
            'bg', 'cs', 'da', 'de', 'en', 'en-AU', 'es', 'fa', 'fi', 'fr', 'hr', 'hu', 'it', 'ja', 'ko',
            'lt', 'nb-NO', 'nl', 'pl', 'pt-BR', 'pt-PT', 'ro', 'ru', 'sv', 'tr', 'uk', 'vi', 'zh-CN', 'zh-TW',
        ]);
    });

    it.each([
        ['de', 'de'],
        ['de-DE', 'de'],
        ['en-US', 'en'],
        ['en-GB', 'en-AU'],
        ['EN-us', 'en'],
        ['en_AU', 'en-AU'],
        ['es-419', 'es'],
        ['nb', 'nb-NO'],
        ['nb-NO', 'nb-NO'],
        ['no', 'nb-NO'],
        ['pt-BR', 'pt-BR'],
        ['pt-PT', 'pt-PT'],
        ['pt_PT', 'pt-PT'],
        ['pt', 'pt-BR'],
        ['nn', 'nb-NO'],
        ['zh', 'zh-CN'],
        ['zh-HK', 'zh-TW'],
        ['kk', 'ru'],
        ['zh-CN', 'zh-CN'],
        ['zh-TW', 'zh-TW'],
        ['zh-Hant-HK', 'zh-TW'],
        ['zh-SG', 'zh-CN'],
    ])('should resolve %s to %s', (locale, language) => {
        expect(resolveLanguage(locale)).toBe(language);
    });

    it.each(['', 'ar', 'he', 'id', 'not a locale!'])('should not resolve %p', (locale) => {
        expect(resolveLanguage(locale)).toBeUndefined();
    });

    it.each([
        ['pt', 'pt-PT'],
        ['pt-BR', 'pt-BR'],
        ['en', 'en'],
    ])('should give react-intl %s as %s', (language, locale) => {
        expect(toIntlLocale(language)).toBe(locale);
    });

    it.each([
        [0, 'faltam 0 s'],
        [1, 'falta 1 s'],
        [2, 'faltam 2 s'],
    ])('should pluralize European Portuguese %i with its own rules', (count, expected) => {
        const message = new IntlMessageFormat(languages.pt.url['renderer.downloadsDropdown.remaining.seconds'], toIntlLocale('pt'));
        expect(message.format({count})).toBe(expected);
    });

    it('should flatten catalog entries to their message', () => {
        expect(toMessages({
            flat: 'Flat',
            described: {defaultMessage: 'Described', description: 'Where it appears'},
        })).toEqual({flat: 'Flat', described: 'Described'});
    });

    it('should render English from en.json', () => {
        const [key, entry] = Object.entries(en)[0];
        expect(languages.en.url[key]).toBe(typeof entry === 'string' ? entry : entry.defaultMessage);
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

    it('should match a regional system locale to its supported language', () => {
        const i18n = new I18nManager();
        app.getLocale.mockReturnValue('de-DE');

        expect(i18n.useConfiguredLanguage(undefined)).toBe(true);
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
        expect(localizeMessage({id: 'simple_key', defaultMessage: 'different_translation'})).toBe('simple_translation');
    });

    it('should default if does not exist', () => {
        expect(localizeMessage({id: 'unsimple_key', defaultMessage: 'different_translation'})).toBe('different_translation');
    });

    it('should replace', () => {
        expect(localizeMessage({id: 'simple_replace_key', defaultMessage: ''}, {key: 'replacement'})).toBe('simple_translation replacement');
    });

    it('should not replace if key is missing', () => {
        expect(localizeMessage({id: 'simple_replace_key', defaultMessage: ''}, {})).toBe('simple_translation {key}');
    });

    it('should replace twice', () => {
        expect(localizeMessage({id: 'replace_two_key', defaultMessage: ''}, {replace: 'replacement1', replace_again: 'replacement2'})).toBe('replacement1 replacement2');
    });

    it('should ignore nested braces', () => {
        expect(localizeMessage({id: 'nested_braces', defaultMessage: ''}, {replace: 'replacement'})).toBe('{replacement}');
    });

    it('should replace multiple of the same', () => {
        expect(localizeMessage({id: 'multiple_same', defaultMessage: ''}, {replace: 'replacement', key: 'key1'})).toBe('replacement replacement key1');
    });
});
