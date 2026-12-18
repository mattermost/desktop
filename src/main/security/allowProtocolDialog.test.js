// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
'use strict';

import fs from 'fs';

import {shell} from 'electron';

import MessageModal from 'app/mainWindow/modals/messageModal';

import {AllowProtocolDialog} from './allowProtocolDialog';

import MainWindow from '../../app/mainWindow/mainWindow';

jest.mock('fs', () => ({
    readFile: jest.fn(),
    writeFile: jest.fn(),
}));

jest.mock('path', () => ({
    resolve: () => 'path',
}));

jest.mock('electron', () => ({
    app: {
        getPath: jest.fn(),
    },
    shell: {
        openExternal: jest.fn(),
    },
}));

jest.mock('app/mainWindow/modals/messageModal', () => ({
    __esModule: true,
    default: {
        showMessageModal: jest.fn(),
    },
}));

jest.mock('common/config/buildConfig', () => ({
    allowedProtocols: [
        'pone',
        'ptwo',
    ],
}));

jest.mock('common/Validator', () => ({
    validateAllowedProtocols: (protocols) => protocols,
}));

jest.mock('app/mainWindow/mainWindow', () => ({
    get: jest.fn(),
}));

jest.mock('main/i18nManager', () => ({
    localizeMessage: jest.fn(),
}));

describe('main/allowProtocolDialog', () => {
    describe('init', () => {
        it('should copy data from file when no error', () => {
            fs.readFile.mockImplementation((fileName, encoding, callback) => {
                callback(null, '["spotify:", "steam:", "git:"]');
            });

            const allowProtocolDialog = new AllowProtocolDialog();
            allowProtocolDialog.init();

            expect(allowProtocolDialog.allowedProtocols).toContain('spotify:');
            expect(allowProtocolDialog.allowedProtocols).toContain('steam:');
            expect(allowProtocolDialog.allowedProtocols).toContain('git:');
        });

        it('should include data from electron-builder', () => {
            const allowProtocolDialog = new AllowProtocolDialog();
            allowProtocolDialog.init();

            expect(allowProtocolDialog.allowedProtocols).toContain('pone:');
            expect(allowProtocolDialog.allowedProtocols).toContain('ptwo:');
        });

        it('should always include http and https', () => {
            const allowProtocolDialog = new AllowProtocolDialog();
            allowProtocolDialog.init();

            expect(allowProtocolDialog.allowedProtocols).toContain('http:');
            expect(allowProtocolDialog.allowedProtocols).toContain('https:');
        });
    });

    describe('addScheme', () => {
        it('should add new scheme to the list', () => {
            const allowProtocolDialog = new AllowProtocolDialog();
            allowProtocolDialog.addScheme('test');

            expect(allowProtocolDialog.allowedProtocols).toContain('test:');
        });

        it('should not add duplicates', () => {
            const allowProtocolDialog = new AllowProtocolDialog();
            allowProtocolDialog.addScheme('test');
            allowProtocolDialog.addScheme('test2');
            allowProtocolDialog.addScheme('test');

            expect(allowProtocolDialog.allowedProtocols).toStrictEqual(['test:', 'test2:']);
        });

        it('should not add blocked protocols', () => {
            const allowProtocolDialog = new AllowProtocolDialog();
            allowProtocolDialog.addScheme('file');
            allowProtocolDialog.addScheme('javascript');
            allowProtocolDialog.addScheme('data');
            allowProtocolDialog.addScheme('vbscript');
            allowProtocolDialog.addScheme('ms-msdt');
            allowProtocolDialog.addScheme('search-ms');
            allowProtocolDialog.addScheme('ms-appinstaller');
            allowProtocolDialog.addScheme('ms-officecmd');

            expect(allowProtocolDialog.allowedProtocols).not.toContain('file:');
            // eslint-disable-next-line no-script-url
            expect(allowProtocolDialog.allowedProtocols).not.toContain('javascript:');
            expect(allowProtocolDialog.allowedProtocols).not.toContain('data:');
            expect(allowProtocolDialog.allowedProtocols).not.toContain('vbscript:');
            expect(allowProtocolDialog.allowedProtocols).not.toContain('ms-msdt:');
            expect(allowProtocolDialog.allowedProtocols).not.toContain('search-ms:');
            expect(allowProtocolDialog.allowedProtocols).not.toContain('ms-appinstaller:');
            expect(allowProtocolDialog.allowedProtocols).not.toContain('ms-officecmd:');
        });
    });

    describe('handleDialogEvent', () => {
        fs.readFile.mockImplementation((fileName, encoding, callback) => {
            callback(null, '["spotify:", "steam:", "git:"]');
        });

        let allowProtocolDialog;
        beforeEach(() => {
            allowProtocolDialog = new AllowProtocolDialog();
            allowProtocolDialog.init();
        });

        it('should open protocol that is already allowed', () => {
            allowProtocolDialog.handleDialogEvent('spotify:album:3AQgdwMNCiN7awXch5fAaG');
            expect(shell.openExternal).toHaveBeenCalledWith('spotify:album:3AQgdwMNCiN7awXch5fAaG');
        });

        it('should preserve the original URL with embedded scheme colons', async () => {
            const promise = Promise.resolve({response: 0});
            MainWindow.get.mockImplementation(() => ({}));
            MessageModal.showMessageModal.mockImplementation(() => promise);
            allowProtocolDialog.handleDialogEvent('myapp://https://myapp.com/v/13123123123');
            await promise;

            expect(shell.openExternal).toHaveBeenCalledWith('myapp://https://myapp.com/v/13123123123');
        });

        it('should not open message box if main window is missing', () => {
            MainWindow.get.mockImplementation(() => null);
            allowProtocolDialog.handleDialogEvent('mattermost://community.mattermost.com');
            expect(shell.openExternal).not.toHaveBeenCalled();
            expect(MessageModal.showMessageModal).not.toHaveBeenCalled();
        });

        describe('main window not null', () => {
            beforeEach(() => {
                MainWindow.get.mockImplementation(() => ({}));
            });

            it('should open the window but not save when clicking Yes', async () => {
                const promise = Promise.resolve({response: 0});
                MessageModal.showMessageModal.mockImplementation(() => promise);
                allowProtocolDialog.handleDialogEvent('mattermost://community.mattermost.com');
                await promise;

                expect(shell.openExternal).toHaveBeenCalledWith('mattermost://community.mattermost.com');
                expect(allowProtocolDialog.allowedProtocols).not.toContain('mattermost:');
                expect(fs.writeFile).not.toHaveBeenCalled();
            });

            it('should open the window and save when clicking Yes and Save', async () => {
                const promise = Promise.resolve({response: 1});
                MessageModal.showMessageModal.mockImplementation(() => promise);
                allowProtocolDialog.handleDialogEvent('mattermost://community.mattermost.com');
                await promise;

                expect(shell.openExternal).toHaveBeenCalledWith('mattermost://community.mattermost.com');
                expect(allowProtocolDialog.allowedProtocols).toContain('mattermost:');
                expect(fs.writeFile).toHaveBeenCalled();
            });

            it('should do nothing when clicking No', async () => {
                const promise = Promise.resolve({response: 2});
                MessageModal.showMessageModal.mockImplementation(() => promise);
                allowProtocolDialog.handleDialogEvent('mattermost://community.mattermost.com');
                await promise;

                expect(shell.openExternal).not.toHaveBeenCalled();
                expect(allowProtocolDialog.allowedProtocols).not.toContain('mattermost:');
                expect(fs.writeFile).not.toHaveBeenCalled();
            });

            it('should not throw error when shell.openExternal fails', async () => {
                const promise = Promise.resolve({response: 0});
                MessageModal.showMessageModal.mockImplementation(() => promise);
                shell.openExternal.mockReturnValue(Promise.reject(new Error('bad protocol')));
                allowProtocolDialog.handleDialogEvent('bad-protocol://community.mattermost.com');
                await promise;

                expect(shell.openExternal).toHaveBeenCalledWith('bad-protocol://community.mattermost.com');
            });

            it('should not show another prompt for the same server and protocol while one is pending', () => {
                MessageModal.showMessageModal.mockImplementation(() => new Promise(() => {}));
                allowProtocolDialog.handleDialogEvent('mattermost://community.mattermost.com', 'server-1');
                allowProtocolDialog.handleDialogEvent('mattermost://other.mattermost.com', 'server-1');

                expect(MessageModal.showMessageModal).toHaveBeenCalledTimes(1);
            });

            it('should show a prompt for the same protocol from a different server', () => {
                MessageModal.showMessageModal.mockImplementation(() => new Promise(() => {}));
                allowProtocolDialog.handleDialogEvent('mattermost://community.mattermost.com', 'server-1');
                allowProtocolDialog.handleDialogEvent('mattermost://community.mattermost.com', 'server-2');

                expect(MessageModal.showMessageModal).toHaveBeenCalledTimes(2);
            });

            it('should show a prompt again once the pending one is answered', async () => {
                const promise = Promise.resolve({response: 2});
                MessageModal.showMessageModal.mockImplementation(() => promise);
                await allowProtocolDialog.handleDialogEvent('mattermost://community.mattermost.com', 'server-1');
                await allowProtocolDialog.handleDialogEvent('mattermost://community.mattermost.com', 'server-1');

                expect(MessageModal.showMessageModal).toHaveBeenCalledTimes(2);
            });
        });
    });

    describe('blocked protocols', () => {
        let allowProtocolDialog;
        beforeEach(() => {
            MainWindow.get.mockImplementation(() => ({}));
            allowProtocolDialog = new AllowProtocolDialog();
        });

        it.each([
            ['file:///etc/passwd'],
            // eslint-disable-next-line no-script-url
            ['javascript:alert(1)'],
            ['data:text/html,<script>alert(1)</script>'],
            ['vbscript:msgbox("hello")'],
            ['ms-msdt:/id PCWDiagnostic'],
            ['search-ms:query=test'],
            ['ms-appinstaller://example.com/package.appinstaller'],
            ['ms-officecmd://example.com/open?url=file.docx'],
        ])('should silently block %s without opening dialog or shell', async (urlStr) => {
            await allowProtocolDialog.handleDialogEvent(urlStr);

            expect(MessageModal.showMessageModal).not.toHaveBeenCalled();
            expect(shell.openExternal).not.toHaveBeenCalled();
        });
    });
});
