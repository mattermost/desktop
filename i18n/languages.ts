// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

export type LanguageInfo = {
    value: string;
    name: string;
    order: number;
};

// Mirrors the locales, names and order of webapp/channels/src/i18n/i18n.ts in mattermost/mattermost.
export const languageInfo: Record<string, LanguageInfo> = {
    de: {value: 'de', name: 'Deutsch', order: 0},
    en: {value: 'en', name: 'English (US)', order: 1},
    'en-AU': {value: 'en-AU', name: 'English (Australia)', order: 2},
    es: {value: 'es', name: 'Español (Alpha)', order: 3},
    fr: {value: 'fr', name: 'Français (Alpha)', order: 4},
    it: {value: 'it', name: 'Italiano (Alpha)', order: 5},
    hu: {value: 'hu', name: 'Magyar (Alpha)', order: 6},
    nl: {value: 'nl', name: 'Nederlands', order: 7},
    pl: {value: 'pl', name: 'Polski', order: 8},
    'pt-BR': {value: 'pt-BR', name: 'Português (Brasil) (Alpha)', order: 9},
    ro: {value: 'ro', name: 'Română (Alpha)', order: 10},
    sv: {value: 'sv', name: 'Svenska', order: 11},
    vi: {value: 'vi', name: 'Tiếng Việt (Beta)', order: 12},
    tr: {value: 'tr', name: 'Türkçe', order: 13},
    bg: {value: 'bg', name: 'Български (Alpha)', order: 14},
    ru: {value: 'ru', name: 'Pусский', order: 15},
    uk: {value: 'uk', name: 'Yкраїнська', order: 16},
    fa: {value: 'fa', name: 'فارسی (Alpha)', order: 17},
    ko: {value: 'ko', name: '한국어', order: 18},
    'zh-CN': {value: 'zh-CN', name: '中文 (简体) (Beta)', order: 19},
    'zh-TW': {value: 'zh-TW', name: '中文 (繁體) (Beta)', order: 20},
    ja: {value: 'ja', name: '日本語', order: 21},
    da: {value: 'da', name: 'Dansk', order: 22},
    cs: {value: 'cs', name: 'Čeština (Experimental)', order: 23},
    hr: {value: 'hr', name: 'Hrvatski (Experimental)', order: 24},
    lt: {value: 'lt', name: 'Lietuvių (Experimental)', order: 25},
    'nb-NO': {value: 'nb-NO', name: 'Norsk bokmål (Experimental)', order: 26},
    'pt-PT': {value: 'pt-PT', name: 'Português (Portugal) (Experimental)', order: 27},
    fi: {value: 'fi', name: 'Suomi (Experimental)', order: 28},
};

// CLDR's `pt` is Brazilian Portuguese, so European Portuguese needs `pt-PT`
// for its plural rules and date and number formats.
const intlLocales: Record<string, string> = {
    pt: 'pt-PT',
};

// The tag that selects a language's locale data in react-intl and Intl.
export function toIntlLocale(value: string): string {
    return intlLocales[value] ?? value;
}

const TRADITIONAL_CHINESE = /^zh-(hant|tw|hk|mo)\b/;

// Maps an OS or browser locale such as "de-DE", "pt_PT", "nb" or "zh-Hant-HK" to
// the closest supported language, or undefined if there is none.
export function resolveLanguage(locale: string): string | undefined {
    if (!locale) {
        return undefined;
    }
    const wanted = locale.replace(/_/g, '-').toLowerCase();
    const values = Object.keys(languageInfo);

    const exact = values.find((value) => value.toLowerCase() === wanted);
    if (exact) {
        return exact;
    }

    const base = wanted.split('-')[0];
    if (base === 'zh') {
        return TRADITIONAL_CHINESE.test(wanted) ? 'zh-TW' : 'zh-CN';
    }
    if (base === 'no' || base === 'nn') {
        return 'nb-NO';
    }
    return values.find((value) => value.toLowerCase() === base) ??
        values.find((value) => value.toLowerCase().split('-')[0] === base);
}
