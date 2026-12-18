// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

'use strict';

import {ModalView} from './modalView';

jest.mock('electron', () => ({
    WebContentsView: jest.fn().mockImplementation(() => ({
        setBackgroundColor: jest.fn(),
        webContents: {
            loadURL: jest.fn(),
            once: jest.fn(),
            isLoading: jest.fn(),
            focus: jest.fn(),
            openDevTools: jest.fn(),
            isDevToolsOpened: jest.fn(),
            closeDevTools: jest.fn(),
            close: jest.fn(),
            isDestroyed: jest.fn(() => false),
        },
        setBounds: jest.fn(),
        setAutoResize: jest.fn(),
    })),
}));

const mockContextMenu = {
    dispose: jest.fn(),
};
jest.mock('main/contextMenu', () => jest.fn().mockImplementation(() => mockContextMenu));

jest.mock('main/utils', () => ({
    getWindowBoundaries: jest.fn(),
}));
jest.mock('main/performanceMonitor', () => ({
    registerView: jest.fn(),
    unregisterView: jest.fn(),
}));
jest.mock('main/themeManager', () => ({
    registerMainWindowView: jest.fn(),
}));

describe('main/views/modalView', () => {
    describe('show', () => {
        const window = {
            contentView: {
                addChildView: jest.fn(),
                removeChildView: jest.fn(),
            },
            isFocused: jest.fn(),
        };
        const onResolve = jest.fn();
        const onReject = jest.fn();
        let modalView;

        beforeEach(() => {
            modalView = new ModalView(
                'test_modal',
                'some_html',
                'preload',
                {value1: 'value-1', value2: 'value-2'},
                onResolve,
                onReject,
                window,
                false,
            );

            modalView.view.webContents.isLoading = jest.fn().mockReturnValue(false);
            window.isFocused.mockReturnValue(true);
        });

        it('should add to window', () => {
            modalView.show();
            expect(window.contentView.addChildView).toHaveBeenCalledWith(modalView.view);
            expect(modalView.status).toBe(1);
        });

        it('should reattach if already attached', () => {
            modalView.windowAttached = window;
            modalView.show();
            expect(window.contentView.removeChildView).toHaveBeenCalledWith(modalView.view);
            expect(window.contentView.addChildView).toHaveBeenCalledWith(modalView.view);
        });

        it('should delay call to focus when the modal is loading', () => {
            let callback;
            modalView.view.webContents.isLoading = jest.fn().mockReturnValue(true);
            modalView.view.webContents.once = jest.fn().mockImplementation((event, cb) => {
                callback = cb;
            });
            modalView.show();
            expect(modalView.view.webContents.once).toHaveBeenCalled();
            expect(modalView.view.webContents.focus).not.toHaveBeenCalled();
            callback();
            expect(modalView.view.webContents.focus).toHaveBeenCalled();
        });

        it('should focus the modal when the window is focused', () => {
            modalView.show();
            expect(modalView.view.webContents.focus).toHaveBeenCalled();
        });

        it('should not focus the modal when the window is not focused', () => {
            window.isFocused.mockReturnValue(false);
            modalView.show();
            expect(modalView.view.webContents.focus).not.toHaveBeenCalled();
        });

        it('should not focus the modal after loading when the window is not focused', () => {
            let callback;
            modalView.view.webContents.isLoading = jest.fn().mockReturnValue(true);
            modalView.view.webContents.once = jest.fn().mockImplementation((event, cb) => {
                callback = cb;
            });
            window.isFocused.mockReturnValue(false);
            modalView.show();
            callback();
            expect(modalView.view.webContents.focus).not.toHaveBeenCalled();
        });

        it('should open dev tools when specified', () => {
            modalView.show(undefined, true);
            expect(modalView.view.webContents.openDevTools).toHaveBeenCalled();
        });
    });

    describe('hide', () => {
        const window = {
            contentView: {
                addChildView: jest.fn(),
                removeChildView: jest.fn(),
            },
        };
        const onResolve = jest.fn();
        const onReject = jest.fn();
        let modalView;

        beforeEach(() => {
            modalView = new ModalView(
                'test_modal',
                'some_html',
                'preload',
                {value1: 'value-1', value2: 'value-2'},
                onResolve,
                onReject,
                window,
                false,
            );

            modalView.view.webContents.isLoading = jest.fn().mockReturnValue(false);
            modalView.windowAttached = window;
        });

        it('should remove browser view and destroy web contents on hide', () => {
            modalView.hide();
            expect(modalView.view.webContents.close).toHaveBeenCalled();
            expect(window.contentView.removeChildView).toHaveBeenCalledWith(modalView.view);
        });

        it('should close dev tools when open', () => {
            modalView.view.webContents.isDevToolsOpened = jest.fn().mockReturnValue(true);
            modalView.hide();
            expect(modalView.view.webContents.closeDevTools).toHaveBeenCalled();
        });

        it('should dispose context menu on hide', () => {
            mockContextMenu.dispose.mockClear();
            modalView.hide();
            expect(mockContextMenu.dispose).toHaveBeenCalled();
        });

        it('should destroy web contents on hide when suspended', () => {
            delete modalView.windowAttached;
            modalView.hide();
            expect(modalView.view.webContents.close).toHaveBeenCalled();
            expect(window.contentView.removeChildView).not.toHaveBeenCalled();
        });
    });
});
