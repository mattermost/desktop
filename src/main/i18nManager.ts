// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {app, ipcMain, webContents} from 'electron';

import {GET_AVAILABLE_LANGUAGES, GET_LANGUAGE_INFORMATION, LANGUAGE_CHANGED} from 'common/communication';
import {Logger} from 'common/log';
import type {MessageDescriptor} from 'common/utils/messages';

import type {Language} from '../../i18n/i18n';
import {languages} from '../../i18n/i18n';
import {resolveLanguage} from '../../i18n/languages';

export function localizeMessage({id, defaultMessage}: MessageDescriptor, values: Record<string, unknown> = {}) {
    let str = i18nManager.currentLanguage.url[id] || defaultMessage;
    for (const key of Object.keys(values)) {
        str = str.replace(new RegExp(`{${key}}`, 'g'), String(values[key]));
    }
    return str;
}

const log = new Logger('i18nManager');

export class I18nManager {
    currentLanguage: Language;

    constructor() {
        this.currentLanguage = this.getLanguages().en;

        ipcMain.handle(GET_LANGUAGE_INFORMATION, this.getCurrentLanguage);
        ipcMain.handle(GET_AVAILABLE_LANGUAGES, this.getAvailableLanguages);
    }

    setLocale = (locale: string) => {
        log.debug('setLocale', {locale});

        const language = resolveLanguage(locale);
        if (language && this.isLanguageAvailable(language)) {
            this.currentLanguage = this.getLanguages()[language];
            log.info('Set new language', {locale, language});
            return true;
        }

        log.warn('Failed to set new language', {locale});
        return false;
    };

    /**
     * Shows the language chosen in Settings, or else the system's, or else
     * English, and tells the app's own windows when that changes them.
     */
    useConfiguredLanguage = (appLanguage?: string) => {
        const wanted = appLanguage ? [appLanguage] : [app.getLocale(), app.getLocaleCountryCode()];
        const locale = wanted.map(resolveLanguage).find((language) => language && this.isLanguageAvailable(language)) ?? 'en';
        if (this.getLanguages()[locale] === this.currentLanguage) {
            return false;
        }
        this.currentLanguage = this.getLanguages()[locale];
        log.info('Set new language', {locale});
        for (const contents of webContents.getAllWebContents()) {
            if (contents.getURL().startsWith('mattermost-desktop://renderer/')) {
                contents.send(LANGUAGE_CHANGED);
            }
        }
        return true;
    };

    getLanguages = () => {
        return languages;
    };

    getAvailableLanguages = () => {
        return Object.keys(languages);
    };

    isLanguageAvailable = (locale: string) => {
        return Boolean(this.getLanguages()[locale]);
    };

    getCurrentLanguage = () => {
        return this.currentLanguage;
    };
}

const i18nManager = new I18nManager();
export default i18nManager;
