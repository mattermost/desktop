// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
import fs from 'fs';
import path from 'path';

import {app, dialog, shell} from 'electron';
import {getDoNotDisturb as getDarwinDoNotDisturb} from 'macos-notification-state';

import Config from 'common/config';
import {APP_UPDATE_KEY} from 'common/constants';
import {DownloadsManager} from 'main/downloadsManager';

const downloadLocationMock = '/path/to/downloads';
const locationMock = '/some/dir/file.txt';
const locationMock1 = '/downloads/file1.txt';
jest.mock('electron', () => {
    class NotificationMock {
        static isSupported = jest.fn();
        static didConstruct = jest.fn();
        constructor() {
            NotificationMock.didConstruct();
        }
        on = jest.fn();
        show = jest.fn();
        click = jest.fn();
        close = jest.fn();
    }
    return {
        app: {
            getAppPath: jest.fn(),
            getPath: jest.fn(() => '/valid/downloads/path'),
            startAccessingSecurityScopedResource: jest.fn(),
        },
        dialog: {
            showSaveDialog: jest.fn(),
        },
        WebContentsView: jest.fn().mockImplementation(() => ({
            webContents: {
                loadURL: jest.fn(),
                focus: jest.fn(),
                send: jest.fn(),
            },
            setBounds: jest.fn(),
        })),
        ipcMain: {
            emit: jest.fn(),
            handle: jest.fn(),
            on: jest.fn(),
            removeHandler: jest.fn(),
            removeListener: jest.fn(),
        },
        Menu: {
            getApplicationMenu: () => ({
                getMenuItemById: jest.fn(),
            }),
        },
        Notification: NotificationMock,
        session: {
            defaultSession: {
                on: jest.fn(),
            },
        },
        shell: {
            showItemInFolder: jest.fn(),
            openPath: jest.fn(),
        },
    };
});
jest.mock('path', () => {
    const original = jest.requireActual('path');
    return {
        ...original,
        resolve: jest.fn(),
        parse: jest.fn(),
    };
});
jest.mock('fs', () => ({
    existsSync: jest.fn().mockReturnValue(false),
    readFileSync: jest.fn().mockImplementation((text) => text),
    writeFile: jest.fn(),
    writeFileSync: jest.fn(),
    unlinkSync: jest.fn(),
    copyFileSync: jest.fn(),
    rmSync: jest.fn(),
}));
jest.mock('macos-notification-state', () => ({
    getDoNotDisturb: jest.fn(),
}));
jest.mock('main/notifications', () => ({}));
jest.mock('app/mainWindow/mainWindow', () => ({
    sendToRenderer: jest.fn(),
    on: jest.fn(),
}));
jest.mock('common/views/viewManager', () => ({
    on: jest.fn(),
}));

jest.mock('app/views/webContentsManager', () => ({
    getViewByWebContentsId: jest.fn(),
}));
jest.mock('common/config', () => {
    const original = jest.requireActual('common/config');
    return {
        ...original,
        canUpgrade: true,
        downloadLocation: downloadLocationMock,
    };
});

jest.mock('common/config/policyConfigLoader', () => ({
    getPolicyConfig: jest.fn().mockReturnValue({}),
    getAppsUseLightTheme: jest.fn().mockReturnValue(true),
}));

const downloadsJson = {
    'file1.txt': {
        addedAt: 1662545584346,
        filename: 'file1.txt',
        mimeType: 'text/plain',
        location: '/downloads/file1.txt',
        progress: 100,
        receivedBytes: 5425,
        state: 'completed',
        totalBytes: 5425,
        type: 'file',
    },
    'file2.txt': {
        addedAt: 1662545588346,
        filename: 'file2.txt',
        mimeType: 'text/plain',
        location: '/downloads/file2.txt',
        progress: 100,
        receivedBytes: 5425,
        state: 'cancelled',
        totalBytes: 5425,
        type: 'file',
    },
};
const nowSeconds = Date.now() / 1000;
const item = {
    getFilename: () => 'file.txt',
    getMimeType: () => 'text/plain',
    getReceivedBytes: () => 2121,
    getStartTime: () => nowSeconds,
    getTotalBytes: () => 4242,
    getSavePath: () => locationMock,
    getURL: () => 'http://some-url.com/some-text.txt',
    hasUserGesture: jest.fn().mockReturnValue(true),
    setSavePath: jest.fn(),
    on: jest.fn(),
    setSaveDialogOptions: jest.fn(),
    once: jest.fn(),
    location: locationMock,
};
const item1 = {
    ...item,
    getFilename: () => 'file1.txt',
    getSavePath: () => locationMock1,
    location: locationMock1,
};
describe('main/downloadsManager', () => {
    beforeEach(() => {
        getDarwinDoNotDisturb.mockReturnValue(false);
    });

    it('should be initialized', () => {
        expect(new DownloadsManager({})).toHaveProperty('downloads', {});
    });
    it('should mark "completed" files that were deleted as "deleted"', () => {
        expect(new DownloadsManager(JSON.stringify(downloadsJson))).toHaveProperty('downloads', {...downloadsJson, 'file1.txt': {...downloadsJson['file1.txt'], state: 'deleted'}});
    });
    it('should handle a new download', async () => {
        const dl = new DownloadsManager({});
        path.parse.mockImplementation(() => ({base: 'file.txt'}));
        dl.willDownloadURLs.set('http://some-url.com/some-text.txt', {filePath: locationMock});
        await dl.handleNewDownload({preventDefault: jest.fn()}, item, {id: 0, getURL: jest.fn(), downloadURL: jest.fn()});
        expect(dl).toHaveProperty('downloads', {'file.txt': {
            addedAt: nowSeconds * 1000,
            filename: 'file.txt',
            mimeType: 'text/plain',
            location: '/some/dir/file.txt',
            progress: 50,
            receivedBytes: 2121,
            state: 'progressing',
            totalBytes: 4242,
            type: 'file',
        }});
    });

    describe('MM-72634 - blob downloads', () => {
        const managers = [];

        const createManager = () => {
            const dl = new DownloadsManager({});
            managers.push(dl);
            return dl;
        };
        const webContents = {id: 0, downloadURL: jest.fn()};

        const createBlobItem = () => {
            let savePath = '';
            let onUpdated;
            let onDone;
            return {
                ...item,
                getFilename: () => 'archive.zip',
                getMimeType: () => 'application/zip',
                getURL: () => 'blob:https://server.com/a1b2c3',
                getSavePath: () => savePath,
                get savePath() {
                    return savePath;
                },
                setSavePath: jest.fn((newPath) => {
                    savePath = newPath;
                }),
                setSaveDialogOptions: jest.fn(),
                hasUserGesture: jest.fn(() => true),
                on: jest.fn((eventName, cb) => {
                    if (eventName === 'updated') {
                        onUpdated = cb;
                    }
                }),
                once: jest.fn((eventName, cb) => {
                    if (eventName === 'done') {
                        onDone = cb;
                    }
                }),
                cancel: jest.fn(() => onDone?.({}, 'cancelled')),
                emitUpdated: (state) => onUpdated?.({}, state),
                finish: (state) => onDone?.({}, state),
            };
        };

        const flushPromises = () => new Promise((resolve) => setImmediate(resolve));

        beforeEach(() => {
            path.parse.mockImplementation(jest.requireActual('path').parse);
            fs.copyFileSync.mockReset();
            fs.rmSync.mockReset();
        });

        afterEach(() => {
            fs.copyFileSync.mockReset();
            global.__IS_MAC_APP_STORE__ = false;
            managers.splice(0).forEach((dl) => dl.onClose());
        });

        it('should keep the original download and save it straight to the default folder', async () => {
            const dl = createManager();
            const event = {preventDefault: jest.fn()};
            const blobItem = createBlobItem();

            await dl.handleNewDownload(event, blobItem, webContents);

            expect(event.preventDefault).not.toHaveBeenCalled();
            expect(webContents.downloadURL).not.toHaveBeenCalled();
            expect(blobItem.setSavePath).toHaveBeenCalledTimes(1);
            expect(blobItem.setSavePath).toHaveBeenCalledWith(path.join(downloadLocationMock, 'archive.zip'));
            expect(blobItem.setSaveDialogOptions).not.toHaveBeenCalled();
            expect(dl.progressingItems.get('archive.zip')).toBe(blobItem);
            expect(dl.downloads['archive.zip']).toMatchObject({
                filename: 'archive.zip',
                location: path.join(downloadLocationMock, 'archive.zip'),
                state: 'progressing',
            });
            expect(fs.copyFileSync).not.toHaveBeenCalled();
            expect(fs.rmSync).not.toHaveBeenCalled();
        });

        it('should use Electron built-in save dialog on non-MAS builds without staging a temporary file', async () => {
            const dl = createManager();
            const event = {preventDefault: jest.fn()};
            const blobItem = createBlobItem();
            blobItem.hasUserGesture.mockReturnValue(false);

            await dl.handleNewDownload(event, blobItem, webContents);

            expect(event.preventDefault).not.toHaveBeenCalled();
            expect(webContents.downloadURL).not.toHaveBeenCalled();
            expect(blobItem.setSavePath).not.toHaveBeenCalled();
            expect(dialog.showSaveDialog).not.toHaveBeenCalled();
            expect(blobItem.setSaveDialogOptions).toHaveBeenCalledWith({
                title: 'archive.zip',
                defaultPath: path.join(downloadLocationMock, 'archive.zip'),
                filters: [
                    {name: 'ZIP (*.zip)', extensions: ['zip']},
                    {name: 'All files', extensions: ['*']},
                ],
            });

            blobItem.emitUpdated('progressing');
            await flushPromises();
            expect(dl.downloads).toEqual({});

            blobItem.setSavePath('/chosen/renamed.zip');
            blobItem.emitUpdated('progressing');
            await flushPromises();
            expect(dl.progressingItems.get('renamed.zip')).toBe(blobItem);
            expect(dl.downloads['renamed.zip']).toMatchObject({
                filename: 'renamed.zip',
                location: '/chosen/renamed.zip',
                state: 'progressing',
            });

            blobItem.finish('completed');
            await flushPromises();
            expect(dl.downloads['renamed.zip']).toMatchObject({
                filename: 'renamed.zip',
                location: '/chosen/renamed.zip',
                state: 'completed',
            });
            expect(dl.progressingItems.has('renamed.zip')).toBe(false);
            expect(fs.copyFileSync).not.toHaveBeenCalled();
            expect(fs.rmSync).not.toHaveBeenCalled();
        });

        it('should record completion when built-in save dialog finishes without an updated event', async () => {
            const dl = createManager();
            const blobItem = createBlobItem();
            blobItem.hasUserGesture.mockReturnValue(false);

            await dl.handleNewDownload({preventDefault: jest.fn()}, blobItem, webContents);

            blobItem.setSavePath('/chosen/renamed.zip');
            blobItem.finish('completed');
            await flushPromises();

            expect(dl.getIsOpen()).toBe(true);
            expect(dl.downloads['renamed.zip']).toMatchObject({
                filename: 'renamed.zip',
                location: '/chosen/renamed.zip',
                state: 'completed',
            });
            expect(fs.copyFileSync).not.toHaveBeenCalled();
            expect(fs.rmSync).not.toHaveBeenCalled();
        });

        it('should ignore cancelled downloads from the built-in save dialog on non-MAS builds', async () => {
            const dl = createManager();
            const blobItem = createBlobItem();
            blobItem.hasUserGesture.mockReturnValue(false);

            await dl.handleNewDownload({preventDefault: jest.fn()}, blobItem, webContents);

            blobItem.emitUpdated('progressing');
            blobItem.finish('cancelled');
            await flushPromises();

            expect(dl.getIsOpen()).toBe(false);
            expect(dl.downloads).toEqual({});
            expect(dl.progressingItems.size).toBe(0);
            expect(fs.copyFileSync).not.toHaveBeenCalled();
            expect(fs.rmSync).not.toHaveBeenCalled();
        });

        it('should stage the download in a uniquely named temporary file and copy it once done on Mac App Store builds', async () => {
            global.__IS_MAC_APP_STORE__ = true;
            const dl = createManager();
            const blobItem = createBlobItem();
            const callOrder = [];
            fs.copyFileSync.mockImplementation(() => callOrder.push('copy'));
            fs.rmSync.mockImplementation(() => callOrder.push('rm'));

            const handled = dl.handleNewDownload({preventDefault: jest.fn()}, blobItem, webContents);
            const tempFile = blobItem.getSavePath();
            blobItem.finish('completed');
            await handled;

            expect(path.dirname(tempFile)).toBe(path.normalize('/valid/downloads/path'));
            expect(path.basename(tempFile)).toMatch(/^mm-download-[0-9a-f-]{36}$/);
            expect(fs.copyFileSync).toHaveBeenCalledWith(tempFile, path.join(downloadLocationMock, 'archive.zip'));
            expect(fs.rmSync).toHaveBeenCalledWith(tempFile, {force: true});
            expect(callOrder).toEqual(['copy', 'rm']);
            expect(dl.downloads['archive.zip']).toMatchObject({
                filename: 'archive.zip',
                location: path.join(downloadLocationMock, 'archive.zip'),
                state: 'completed',
            });
        });

        it('should save to the path and bookmark chosen in the save dialog on Mac App Store builds', async () => {
            global.__IS_MAC_APP_STORE__ = true;
            const dl = createManager();
            const blobItem = createBlobItem();
            blobItem.hasUserGesture.mockReturnValue(false);
            dialog.showSaveDialog.mockResolvedValue({canceled: false, filePath: '/chosen/renamed.zip', bookmark: 'some-bookmark'});
            const stopAccessing = jest.fn();
            app.startAccessingSecurityScopedResource.mockReturnValue(stopAccessing);

            const handled = dl.handleNewDownload({preventDefault: jest.fn()}, blobItem, webContents);
            const tempFile = blobItem.getSavePath();
            blobItem.finish('completed');
            await handled;

            expect(app.startAccessingSecurityScopedResource).toHaveBeenCalledWith('some-bookmark');
            expect(fs.copyFileSync).toHaveBeenCalledWith(tempFile, '/chosen/renamed.zip');
            expect(stopAccessing).toHaveBeenCalled();
            expect(dl.bookmarks.get('renamed.zip')).toEqual({originalPath: '/chosen/renamed.zip', bookmark: 'some-bookmark'});
            expect(dl.downloads['renamed.zip']).toMatchObject({
                filename: 'renamed.zip',
                location: '/chosen/renamed.zip',
                state: 'completed',
                bookmark: 'some-bookmark',
            });
        });

        it('should cancel the download and remove the temporary file when the save dialog is cancelled on Mac App Store builds', async () => {
            global.__IS_MAC_APP_STORE__ = true;
            const dl = createManager();
            const blobItem = createBlobItem();
            blobItem.hasUserGesture.mockReturnValue(false);
            dialog.showSaveDialog.mockResolvedValue({canceled: true});

            await dl.handleNewDownload({preventDefault: jest.fn()}, blobItem, webContents);

            expect(blobItem.cancel).toHaveBeenCalled();
            expect(fs.copyFileSync).not.toHaveBeenCalled();
            expect(fs.rmSync).toHaveBeenCalledWith(blobItem.getSavePath(), {force: true});
            expect(dl.downloads).toEqual({});
        });

        it('should mark the download as interrupted when it cannot be copied to its destination', async () => {
            global.__IS_MAC_APP_STORE__ = true;
            const dl = createManager();
            const blobItem = createBlobItem();
            fs.copyFileSync.mockImplementation(() => {
                throw new Error('EACCES: permission denied');
            });

            const handled = dl.handleNewDownload({preventDefault: jest.fn()}, blobItem, webContents);
            blobItem.finish('completed');
            await handled;

            expect(fs.rmSync).toHaveBeenCalledWith(blobItem.getSavePath(), {force: true});
            expect(dl.downloads['archive.zip'].state).toBe('interrupted');
        });

        it('should not copy or bookmark a blob download that did not complete on Mac App Store builds', async () => {
            global.__IS_MAC_APP_STORE__ = true;
            const dl = createManager();
            const blobItem = createBlobItem();
            blobItem.hasUserGesture.mockReturnValue(false);
            dialog.showSaveDialog.mockResolvedValue({canceled: false, filePath: '/chosen/renamed.zip', bookmark: 'some-bookmark'});

            const handled = dl.handleNewDownload({preventDefault: jest.fn()}, blobItem, webContents);
            blobItem.finish('interrupted');
            await handled;

            expect(fs.copyFileSync).not.toHaveBeenCalled();
            expect(app.startAccessingSecurityScopedResource).not.toHaveBeenCalled();
            expect(dl.bookmarks.has('renamed.zip')).toBe(false);
            expect(fs.rmSync).toHaveBeenCalledWith(blobItem.getSavePath(), {force: true});
            expect(dl.downloads['renamed.zip'].state).toBe('interrupted');
        });

        it('should stop accessing the bookmark and not record it when the copy to the chosen location fails', async () => {
            global.__IS_MAC_APP_STORE__ = true;
            const dl = createManager();
            const blobItem = createBlobItem();
            blobItem.hasUserGesture.mockReturnValue(false);
            dialog.showSaveDialog.mockResolvedValue({canceled: false, filePath: '/chosen/renamed.zip', bookmark: 'some-bookmark'});
            const stopAccessing = jest.fn();
            app.startAccessingSecurityScopedResource.mockReturnValue(stopAccessing);
            fs.copyFileSync.mockImplementation(() => {
                throw new Error('ENOENT: no such file or directory');
            });

            const handled = dl.handleNewDownload({preventDefault: jest.fn()}, blobItem, webContents);
            blobItem.finish('completed');
            await handled;

            expect(stopAccessing).toHaveBeenCalled();
            expect(dl.bookmarks.has('renamed.zip')).toBe(false);
            expect(dl.downloads['renamed.zip']).toMatchObject({state: 'interrupted', bookmark: undefined});
            expect(fs.rmSync).toHaveBeenCalledWith(blobItem.getSavePath(), {force: true});
        });

        it('should still record the download when the temporary file cannot be removed', async () => {
            global.__IS_MAC_APP_STORE__ = true;
            const dl = createManager();
            const blobItem = createBlobItem();
            fs.rmSync.mockImplementationOnce(() => {
                throw new Error('EBUSY: resource busy or locked');
            });

            const handled = dl.handleNewDownload({preventDefault: jest.fn()}, blobItem, webContents);
            blobItem.finish('completed');
            await expect(handled).resolves.not.toThrow();

            expect(dl.downloads['archive.zip'].state).toBe('completed');
        });
    });

    it('should monitor network to retrieve the file size of downloading items', () => {
        const dl = new DownloadsManager({});
        const details = {
            responseHeaders: {
                'content-encoding': ['gzip'],
                'x-uncompressed-content-length': ['4242'],
                'content-disposition': ['attachment; filename="file.txt"; foobar'],
            },
        };
        dl.webRequestOnHeadersReceivedHandler(details, jest.fn());
        expect(dl.fileSizes.get('file.txt')).toBe('4242');
    });

    it('MM-68690 - should not throw when content-disposition header is missing', () => {
        const dl = new DownloadsManager({});
        const details = {
            responseHeaders: {
                'content-encoding': ['gzip'],
                'x-uncompressed-content-length': ['4242'],
            },
        };
        const cb = jest.fn();
        expect(() => dl.webRequestOnHeadersReceivedHandler(details, cb)).not.toThrow();
        expect(cb).toHaveBeenCalledWith({});
        expect(dl.fileSizes.size).toBe(0);
    });

    it('should clear the downloads list', () => {
        const dl = new DownloadsManager(JSON.stringify(downloadsJson));
        dl.clearDownloadsDropDown();
        expect(dl).toHaveProperty('downloads', {});
    });

    it('should open downloads folder if file deleted', () => {
        const dl = new DownloadsManager(JSON.stringify(downloadsJson));
        path.parse.mockImplementation(() => ({base: 'file1.txt'}));
        dl.showFileInFolder(item1);
        expect(shell.openPath).toHaveBeenCalledWith(downloadLocationMock);
    });

    it('should show the file in the downloads folder', () => {
        const dl = new DownloadsManager(JSON.stringify(downloadsJson));
        fs.existsSync.mockReturnValueOnce(true);
        path.parse.mockImplementation(() => ({base: 'file1.txt'}));
        dl.showFileInFolder(item1);
        expect(shell.showItemInFolder).toHaveBeenCalledWith(locationMock1);
    });

    it('MM-48483 - should remove an invalid file from the list on startup', () => {
        const dl = new DownloadsManager(JSON.stringify({
            ...downloadsJson,
            'invalid_file1.txt': undefined,
            'invalid_file2.txt': {},
            'invalid_file3.txt': {invalidProperty: 'something'},
            'invalid_file4.txt': {
                state: 'completed',
                type: 'file',
            },
            'invalid_file5.txt': {
                filename: 'invalid_file5.txt',
                type: 'file',
            },
            'invalid_file6.txt': {
                filename: 'invalid_file5.txt',
                state: 'completed',
            },
        }));
        expect(Object.keys(dl.downloads).includes('invalid_file1.txt')).toBe(false);
        expect(Object.keys(dl.downloads).includes('invalid_file2.txt')).toBe(false);
        expect(Object.keys(dl.downloads).includes('invalid_file3.txt')).toBe(false);
        expect(Object.keys(dl.downloads).includes('invalid_file4.txt')).toBe(false);
        expect(Object.keys(dl.downloads).includes('invalid_file5.txt')).toBe(false);
        expect(Object.keys(dl.downloads).includes('invalid_file6.txt')).toBe(false);
    });

    describe('doneEventController', () => {
        const bookmarkedItem = {
            ...item,
            savePath: '/temp/file.txt',
        };

        const setupBookmark = (dl) => {
            path.parse.mockImplementation(() => ({base: 'file.txt'}));
            path.resolve.mockImplementation((...args) => args.join('/'));
            dl.open = true;
            dl.bookmarks.set('file.txt', {originalPath: locationMock, bookmark: 'some-bookmark'});
        };

        it('should copy the downloaded file to its bookmarked location', async () => {
            const dl = new DownloadsManager({});
            setupBookmark(dl);
            const stopAccessing = jest.fn();
            app.startAccessingSecurityScopedResource.mockReturnValue(stopAccessing);

            await dl.doneEventController({}, 'completed', bookmarkedItem, {id: 0});

            expect(fs.copyFileSync).toHaveBeenCalledWith('/valid/downloads/path/file.txt', locationMock);
            expect(stopAccessing).toHaveBeenCalled();
            expect(dl.downloads['file.txt'].state).toBe('completed');
            expect(dl.downloads['file.txt'].location).toBe(locationMock);
        });

        it('MM-70565 - should not throw when the downloaded file cannot be copied', async () => {
            const dl = new DownloadsManager({});
            setupBookmark(dl);
            const stopAccessing = jest.fn();
            app.startAccessingSecurityScopedResource.mockReturnValue(stopAccessing);
            fs.copyFileSync.mockImplementation(() => {
                throw new Error('ENOENT: no such file or directory');
            });

            await expect(dl.doneEventController({}, 'completed', bookmarkedItem, {id: 0})).resolves.not.toThrow();

            expect(stopAccessing).toHaveBeenCalled();
            expect(dl.downloads['file.txt'].state).toBe('interrupted');
            expect(dl.bookmarks.has('file.txt')).toBe(false);
        });

        it('MM-70565 - should not throw when the bookmark cannot be accessed', async () => {
            const dl = new DownloadsManager({});
            setupBookmark(dl);
            app.startAccessingSecurityScopedResource.mockImplementation(() => {
                throw new Error('invalid bookmark');
            });

            await expect(dl.doneEventController({}, 'completed', bookmarkedItem, {id: 0})).resolves.not.toThrow();

            expect(fs.copyFileSync).not.toHaveBeenCalled();
            expect(dl.downloads['file.txt'].state).toBe('interrupted');
        });

        it('MM-70565 - should not throw when an interrupted download cannot be copied', async () => {
            const dl = new DownloadsManager({});
            setupBookmark(dl);
            app.startAccessingSecurityScopedResource.mockReturnValue(jest.fn());
            fs.copyFileSync.mockImplementation(() => {
                throw new Error('ENOENT: no such file or directory');
            });

            await expect(dl.doneEventController({}, 'cancelled', bookmarkedItem, {id: 0})).resolves.not.toThrow();

            expect(dl.downloads['file.txt'].state).toBe('interrupted');
        });

        it('should not attempt to copy anything for downloads without a bookmark', async () => {
            const dl = new DownloadsManager({});
            path.parse.mockImplementation(() => ({base: 'file.txt'}));
            dl.open = true;

            await dl.doneEventController({}, 'completed', bookmarkedItem, {id: 0});

            expect(fs.copyFileSync).not.toHaveBeenCalled();
            expect(app.startAccessingSecurityScopedResource).not.toHaveBeenCalled();
            expect(dl.downloads['file.txt'].state).toBe('completed');
        });

        it('should finish bookkeeping when dropdown is closed and view or webContents is gone', async () => {
            const dl = new DownloadsManager({});
            path.parse.mockImplementation(() => ({base: 'file.txt'}));
            dl.open = false;
            dl.progressingItems.set('file.txt', bookmarkedItem);

            await dl.doneEventController({}, 'completed', bookmarkedItem, {id: 0, isDestroyed: () => false});

            expect(dl.downloads['file.txt'].state).toBe('completed');
            expect(dl.progressingItems.has('file.txt')).toBe(false);

            dl.progressingItems.set('file.txt', bookmarkedItem);
            await dl.doneEventController({}, 'completed', bookmarkedItem, {
                get id() {
                    throw new Error('Object has been destroyed');
                },
                isDestroyed: () => true,
            });

            expect(dl.downloads['file.txt'].state).toBe('completed');
            expect(dl.progressingItems.has('file.txt')).toBe(false);
            dl.onClose();
        });
    });

    it('should remove updates if they are disabled', () => {
        const file = JSON.stringify({
            ...downloadsJson,
            [APP_UPDATE_KEY]: {
                type: 'update',
                progress: 0,
                location: '',
                addedAt: 0,
                receivedBytes: 0,
                totalBytes: 0,
                state: 'available',
                filename: '1.2.3',
            },
        });
        const dl = new DownloadsManager(file);
        expect(dl.hasUpdate()).toBe(true);
        Config.canUpgrade = false;
        dl.init();
        expect(dl.hasUpdate()).toBe(false);
    });

    it('should not call downloadURL when webContents is null', async () => {
        const dl = new DownloadsManager({});
        path.parse.mockImplementation(() => ({base: 'file.txt', name: 'file', ext: '.txt'}));
        const preventDefault = jest.fn();

        await expect(dl.handleNewDownload({preventDefault}, item, null)).resolves.toBeUndefined();

        expect(preventDefault).toHaveBeenCalled();
        expect(dl.willDownloadURLs.size).toBe(0);
    });

    it('should not call downloadURL when webContents is destroyed', async () => {
        const dl = new DownloadsManager({});
        path.parse.mockImplementation(() => ({base: 'file.txt', name: 'file', ext: '.txt'}));
        const preventDefault = jest.fn();
        const downloadURL = jest.fn();
        const webContents = {id: 0, downloadURL, isDestroyed: () => true};

        await expect(dl.handleNewDownload({preventDefault}, item, webContents)).resolves.toBeUndefined();

        expect(preventDefault).toHaveBeenCalled();
        expect(downloadURL).not.toHaveBeenCalled();
        expect(dl.willDownloadURLs.size).toBe(0);
    });

    it('should call downloadURL when webContents is valid', async () => {
        const dl = new DownloadsManager({});
        path.parse.mockImplementation(() => ({base: 'file.txt', name: 'file', ext: '.txt'}));
        const preventDefault = jest.fn();
        const downloadURL = jest.fn();
        const webContents = {id: 0, downloadURL, isDestroyed: () => false};

        await dl.handleNewDownload({preventDefault}, item, webContents);

        expect(preventDefault).toHaveBeenCalled();
        expect(downloadURL).toHaveBeenCalledWith('http://some-url.com/some-text.txt');
        expect(dl.willDownloadURLs.has('http://some-url.com/some-text.txt')).toBe(true);
    });
});

