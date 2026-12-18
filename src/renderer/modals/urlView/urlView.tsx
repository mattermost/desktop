// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';
import {createRoot} from 'react-dom/client';

import UrlView from 'renderer/components/UrlView';
import setupDarkMode from 'renderer/modals/darkMode';

setupDarkMode();

const start = async () => {
    createRoot(document.getElementById('app')!).render(
        <UrlView/>,
    );
};

start();
