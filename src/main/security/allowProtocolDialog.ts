// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.
'use strict';

import fs from 'fs';

import MessageModal from 'app/mainWindow/modals/messageModal';
import buildConfig from 'common/config/buildConfig';
import {Logger} from 'common/log';
import {parseURL} from 'common/utils/url';
import * as Validator from 'common/Validator';
import {localizeMessage} from 'main/i18nManager';
import {openExternalSafely} from 'main/utils';

import MainWindow from '../../app/mainWindow/mainWindow';
import {allowedProtocolFile} from '../constants';

const log = new Logger('AllowProtocolDialog');

// Protocols that must never be opened via shell.openExternal regardless of user choice.
// These are known attack vectors for remote code execution or local file access.
const BLOCKED_PROTOCOLS = new Set([
    'file:',
    // eslint-disable-next-line no-script-url
    'javascript:',
    'data:',
    'vbscript:',
    'ms-msdt:', // CVE-2021-34527 / Follina — MSDT remote code execution
    'search-ms:', // Windows Search protocol — can be abused for UNC path injection
    'ms-appinstaller:', // CVE-2021-43890 — App Installer malware distribution vector
    'ms-officecmd:', // Office command handler — can trigger macro execution
]);

export class AllowProtocolDialog {
    allowedProtocols: string[];
    private inflightPrompts: Set<string>;

    constructor() {
        this.allowedProtocols = [];
        this.inflightPrompts = new Set();
    }

    init = () => {
        fs.readFile(allowedProtocolFile, 'utf-8', (err, data) => {
            if (!err) {
                this.allowedProtocols = JSON.parse(data);
                this.allowedProtocols = Validator.validateAllowedProtocols(this.allowedProtocols) || [];
            }
            this.addScheme('http');
            this.addScheme('https');
            buildConfig.allowedProtocols.forEach(this.addScheme);
        });
    };

    addScheme = (scheme: string) => {
        const proto = `${scheme}:`;
        if (BLOCKED_PROTOCOLS.has(proto)) {
            log.warn(`Refusing to add blocked protocol to allowlist: ${proto}`);
            return;
        }
        if (!this.allowedProtocols.includes(proto)) {
            this.allowedProtocols.push(proto);
        }
    };

    handleDialogEvent = async (url: string, serverId?: string) => {
        const parsedURL = parseURL(url);
        if (!parsedURL) {
            return;
        }
        const protocol = parsedURL.protocol;

        if (BLOCKED_PROTOCOLS.has(protocol)) {
            log.warn(`Blocked attempt to open dangerous protocol: ${protocol}`);
            return;
        }

        try {
            if (this.allowedProtocols.indexOf(protocol) !== -1) {
                await openExternalSafely(url);
                return;
            }
            const mainWindow = MainWindow.get();
            if (!mainWindow) {
                return;
            }

            const promptKey = `${serverId}:${protocol}`;
            if (this.inflightPrompts.has(promptKey)) {
                log.debug('Ignoring protocol dialog while one is already pending', {protocol});
                return;
            }
            this.inflightPrompts.add(promptKey);

            const {response} = await MessageModal.showMessageModal({
                title: localizeMessage({id: 'main.allowProtocolDialog.title', defaultMessage: 'Open external app?'}),
                message: localizeMessage({id: 'main.allowProtocolDialog.message', defaultMessage: '{protocol} link requires an external application.'}, {protocol}),
                detail: localizeMessage({id: 'main.allowProtocolDialog.detail', defaultMessage: 'The requested link is {URL}. Do you want to continue?'}, {URL: url}),
                defaultId: 2,
                type: 'warning',
                buttons: [
                    localizeMessage({id: 'label.yes', defaultMessage: 'Yes'}),
                    localizeMessage({id: 'main.allowProtocolDialog.button.saveProtocolAsAllowed', defaultMessage: 'Yes, always allow {protocol}'}, {protocol}),
                    localizeMessage({id: 'label.no', defaultMessage: 'No'}),
                ],
                cancelId: 2,
            }, {serverId});
            this.inflightPrompts.delete(promptKey);

            switch (response) {
            case 1: {
                this.allowedProtocols.push(protocol);
                function handleError(err: NodeJS.ErrnoException | null) {
                    if (err) {
                        log.error(err);
                    }
                }
                fs.writeFile(allowedProtocolFile, JSON.stringify(this.allowedProtocols), handleError);
                await openExternalSafely(url);
                break;
            }
            case 0:
                await openExternalSafely(url);
                break;
            }
        } catch (error) {
            log.warn('Could not open external URL', {error});
        }
    };
}

const allowProtocolDialog = new AllowProtocolDialog();
export default allowProtocolDialog;
