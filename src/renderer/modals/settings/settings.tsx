// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';
import {createRoot} from 'react-dom/client';

import SettingsModal from '../../components/SettingsModal';
import IntlProvider from '../../intl_provider';
import setupDarkMode from '../darkMode';

setupDarkMode();

const onClose = () => {
    window.desktop.modals.finishModal();
};

const start = async () => {
    createRoot(document.getElementById('app')!).render(
        (
            <IntlProvider>
                <SettingsModal
                    onClose={onClose}
                />
            </IntlProvider>
        )
        ,
    );
};

// Deny drag&drop navigation in mainWindow.
document.addEventListener('dragover', (event) => event.preventDefault());
document.addEventListener('drop', (event) => event.preventDefault());

start();
