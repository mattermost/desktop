// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {app} from 'electron';

import MainWindow from 'app/mainWindow/mainWindow';
import MessageModal from 'app/mainWindow/modals/messageModal';
import ModalManager from 'app/mainWindow/modals/modalManager';
import ServerManager from 'common/servers/serverManager';
import {getLocalPreload} from 'main/utils';

import {
    handleWelcomeScreenModal,
    handleMainWindowIsShown,
    handleToggleSecureInput,
    handleShowSettingsModal,
} from './intercom';

jest.mock('electron', () => ({
    app: {
        setSecureKeyboardEntryEnabled: jest.fn(),
        once: jest.fn(),
        removeListener: jest.fn(),
    },
}));
jest.mock('main/secureStorage', () => ({
    setSecret: jest.fn(),
    deleteSecret: jest.fn(),
    getSecret: jest.fn(),
}));

jest.mock('app/serverHub', () => ({}));
jest.mock('common/config', () => ({
    setServers: jest.fn(),
}));
jest.mock('main/notifications', () => ({}));
jest.mock('common/servers/serverManager', () => ({
    setViewIsOpen: jest.fn(),
    getAllServers: jest.fn(),
    hasServers: jest.fn(),
    addServer: jest.fn(),
    editServer: jest.fn(),
    removeServer: jest.fn(),
    getServer: jest.fn(),
    getView: jest.fn(),
    getLastActiveTabForServer: jest.fn(),
}));
jest.mock('main/utils', () => ({
    getLocalPreload: jest.fn(),
}));
jest.mock('common/views/viewManager', () => ({}));
jest.mock('app/mainWindow/modals/modalManager', () => ({
    addModal: jest.fn(),
    addPriorityModal: jest.fn(),
}));
jest.mock('app/mainWindow/modals/messageModal', () => ({
    isCloseConfirmOpen: jest.fn(),
}));
jest.mock('app/mainWindow/mainWindow', () => ({
    get: jest.fn(),
    once: jest.fn(),
    on: jest.fn(),
}));

jest.mock('./app', () => ({}));

describe('main/app/intercom', () => {
    describe('handleWelcomeScreenModal', () => {
        beforeEach(() => {
            getLocalPreload.mockReturnValue('/some/preload.js');
            MainWindow.get.mockReturnValue({});

            ServerManager.hasServers.mockReturnValue(false);
        });

        it('should show welcomeScreen modal', async () => {
            const promise = Promise.resolve({});
            ModalManager.addModal.mockReturnValue(promise);

            handleWelcomeScreenModal();
            expect(ModalManager.addModal).toHaveBeenCalledWith('welcomeScreen', 'mattermost-desktop://renderer/welcomeScreen.html', '/some/preload.js', {prefillURL: undefined}, {}, true);
        });

        // The welcome screen stores a server only when the url has one plain host.
        // A value with no scheme is checked beside the https form produced when a scheme is added.
        it.each([
            {label: 'a comma', url: 'https://a,b.example', outcome: 'omit'},
            {label: 'a comma and an asterisk', url: 'https://*,*.example', outcome: 'omit'},
            {label: 'a value without a scheme', url: '*,*.example', outcome: 'omit'},
            {label: 'another value without a scheme', url: 'a,b.example', outcome: 'omit'},
            {label: 'only the scheme', url: 'https://', outcome: 'omit'},
            {label: 'an empty url', url: '', outcome: 'omit'},
            {label: 'a missing url', url: undefined, outcome: 'omit'},
            {label: 'only letters and dots', url: 'https://server.example.com', outcome: 'keep'},
            {label: 'an underscore', url: 'https://internal_host.example', outcome: 'keep'},
            {label: 'an IPv6 address', url: 'https://[2001:db8::1]/', outcome: 'keep'},
        ])('should $outcome the server url from the welcome screen for $label', async ({url, outcome}) => {
            ServerManager.addServer.mockClear();
            const data = {name: 'server', url};
            const promise = Promise.resolve(data);
            ModalManager.addModal.mockReturnValue(promise);

            handleWelcomeScreenModal();
            await promise;

            if (outcome === 'keep') {
                expect(ServerManager.addServer).toHaveBeenCalledWith(data, undefined);
                return;
            }
            expect(ServerManager.addServer).not.toHaveBeenCalled();
        });

        it.each([
            {prefillURL: 'example.com'},
            {prefillURL: 'example.com?x=1'},
        ])('keeps the initial load URL on the server origin for prefill $prefillURL', async ({prefillURL}) => {
            ServerManager.addServer.mockClear();
            const data = {name: 'example', url: 'https://example.com'};
            const promise = Promise.resolve(data);
            ModalManager.addModal.mockReturnValue(promise);

            handleWelcomeScreenModal(prefillURL);
            await promise;

            expect(ServerManager.addServer).toHaveBeenCalledTimes(1);
            const initialLoadURL = ServerManager.addServer.mock.calls[0][1];
            expect([undefined, 'https://example.com']).toContain(initialLoadURL?.origin);
        });

        it.each([
            {prefillURL: 'example.com/', serverURL: 'https://example.com', expected: 'https://example.com/'},
            {prefillURL: 'community.mattermost.com/core/channels/release-desktop-apps', serverURL: 'https://community.mattermost.com', expected: 'https://community.mattermost.com/core/channels/release-desktop-apps'},
            {prefillURL: 'community.mattermost.com/core/pl/7tgnrd68xpgntqemxchgdfq8ka', serverURL: 'https://community.mattermost.com', expected: 'https://community.mattermost.com/core/pl/7tgnrd68xpgntqemxchgdfq8ka'},
            {prefillURL: 'example.com/team/channels/town-square?x=1', serverURL: 'https://example.com', expected: 'https://example.com/team/channels/town-square?x=1'},
            {prefillURL: 'example.com/mattermost/team/channels/x', serverURL: 'https://example.com/mattermost', expected: 'https://example.com/mattermost/team/channels/x'},
        ])('should set the initial load URL to $expected for prefill $prefillURL', async ({prefillURL, serverURL, expected}) => {
            ServerManager.addServer.mockClear();
            const data = {name: 'server', url: serverURL};
            const promise = Promise.resolve(data);
            ModalManager.addModal.mockReturnValue(promise);

            handleWelcomeScreenModal(prefillURL);
            await promise;

            expect(ServerManager.addServer).toHaveBeenCalledTimes(1);
            expect(ServerManager.addServer.mock.calls[0][1]?.toString()).toBe(expected);
        });
    });

    describe('handleMainWindowIsShown', () => {
        it('MM-48079 should not show onboarding screen or server screen if GPO server is pre-configured', () => {
            getLocalPreload.mockReturnValue('/some/preload.js');
            MainWindow.get.mockReturnValue({
                isVisible: () => true,
                once: jest.fn(),
            });
            ServerManager.hasServers.mockReturnValue(true);

            handleMainWindowIsShown();
            expect(ModalManager.addModal).not.toHaveBeenCalled();
        });
    });

    describe('handleShowSettingsModal', () => {
        beforeEach(() => {
            getLocalPreload.mockReturnValue('/some/preload.js');
            MainWindow.get.mockReturnValue({});
        });

        it('should open settings modal using addPriorityModal', () => {
            handleShowSettingsModal();
            expect(ModalManager.addPriorityModal).toHaveBeenCalledWith('settingsModal', 'mattermost-desktop://renderer/settings.html', '/some/preload.js', null, {});
        });

        it('should not open settings modal if no main window', () => {
            MainWindow.get.mockReturnValue(null);
            handleShowSettingsModal();
            expect(ModalManager.addPriorityModal).not.toHaveBeenCalled();
        });

        it('should not open settings modal while the close app modal is open', () => {
            MessageModal.isCloseConfirmOpen.mockReturnValue(true);
            handleShowSettingsModal();
            expect(ModalManager.addPriorityModal).not.toHaveBeenCalled();
        });
    });

    describe('handleToggleSecureInput', () => {
        beforeEach(() => {
            MainWindow.get.mockReturnValue({
                isFocused: () => true,
            });
        });

        afterEach(() => {
            jest.resetAllMocks();
        });

        it('should not fire for OSes that are not macOS', () => {
            const originalPlatform = process.platform;
            Object.defineProperty(process, 'platform', {
                value: 'linux',
            });

            handleToggleSecureInput({}, true);

            Object.defineProperty(process, 'platform', {
                value: originalPlatform,
            });

            expect(app.setSecureKeyboardEntryEnabled).not.toHaveBeenCalled();
        });

        it('should not fire if window is not focused', () => {
            MainWindow.get.mockReturnValue({isFocused: () => false});
            handleToggleSecureInput({}, true);

            expect(app.setSecureKeyboardEntryEnabled).not.toHaveBeenCalled();
        });
    });
});
