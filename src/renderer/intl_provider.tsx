// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';
import {IntlProvider as BaseIntlProvider} from 'react-intl';

import type {Language} from '../../i18n/i18n';
import {toIntlLocale} from '../../i18n/languages';

type State = {
    language?: Language;
}

export default class IntlProvider extends React.PureComponent<any, State> {
    constructor(props: any) {
        super(props);
        this.state = {};
    }

    private offLanguageChange?: () => void;

    async componentDidMount() {
        this.offLanguageChange = window.desktop.onLanguageChange(this.getLanguageInformation);
        await this.getLanguageInformation();
    }

    componentWillUnmount() {
        this.offLanguageChange?.();
    }

    getLanguageInformation = async () => {
        const language = await window.desktop.getLanguageInformation();
        this.setState({language});
    };

    render() {
        if (!this.state.language) {
            return null;
        }

        return (
            <BaseIntlProvider
                locale={toIntlLocale(this.state.language.value)}
                messages={this.state.language.url}
                textComponent='span'
                wrapRichTextChunksInFragment={false}
            >
                {this.props.children}
            </BaseIntlProvider>
        );
    }
}
