// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import IntlProvider from './intl_provider';

const english = {value: 'en', name: 'English', url: {}};
const french = {value: 'fr', name: 'Français', url: {}};

describe('renderer/intl_provider', () => {
    let languageChanged: () => Promise<void>;
    const offLanguageChange = jest.fn();
    const getLanguageInformation = jest.fn();

    beforeEach(() => {
        jest.clearAllMocks();
        getLanguageInformation.mockResolvedValue(english);
        Object.assign(global, {window: {
            desktop: {
                getLanguageInformation,
                onLanguageChange: jest.fn((listener) => {
                    languageChanged = listener;
                    return offLanguageChange;
                }),
            },
        }});
    });

    afterEach(() => {
        delete (global as {window?: unknown}).window;
    });

    const mount = async () => {
        const provider = new IntlProvider({});
        provider.setState = jest.fn();
        await provider.componentDidMount();
        return provider;
    };

    it('should load the current language on mount', async () => {
        const provider = await mount();

        expect(window.desktop.onLanguageChange).toHaveBeenCalledTimes(1);
        expect(provider.setState).toHaveBeenCalledWith({language: english});
    });

    it('should load the new language when it changes', async () => {
        const provider = await mount();
        getLanguageInformation.mockResolvedValue(french);

        await languageChanged();

        expect(getLanguageInformation).toHaveBeenCalledTimes(2);
        expect(provider.setState).toHaveBeenLastCalledWith({language: french});
    });

    it('should stop listening on unmount', async () => {
        const provider = await mount();

        provider.componentWillUnmount();

        expect(offLanguageChange).toHaveBeenCalledTimes(1);
    });
});
