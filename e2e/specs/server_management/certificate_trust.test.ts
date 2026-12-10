// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import * as fs from 'fs';
import * as path from 'path';

import {test, expect} from '../../fixtures/index';
import {demoConfig} from '../../helpers/config';
import {answerMessageModal, isMessageModalOpen} from '../../helpers/dialog';
import {launchDirectTestApp} from '../../helpers/directLaunch';
import {closeElectronApp, closeElectronAppFast} from '../../helpers/electronApp';
import {buildServerMap} from '../../helpers/serverMap';
import {isTransientEvaluateError, isTransientNavigationError} from '../../helpers/testRefs';

const EXPIRED_CERT_URL = 'https://expired.badssl.com';

test(
    'MM-T2631 SEC-03 trusting an invalid certificate allows the server view to load',
    {tag: ['@P1', '@all']},
    async ({}, testInfo) => {
        const userDataDir = path.join(testInfo.outputDir, 'userdata');
        const badConfig = {
            ...demoConfig,
            servers: [
                {
                    name: 'Expired Cert',
                    url: EXPIRED_CERT_URL,
                    order: 0,
                },
            ],
            lastActiveServer: 0,
        };

        fs.mkdirSync(userDataDir, {recursive: true});
        fs.writeFileSync(path.join(userDataDir, 'config.json'), JSON.stringify(badConfig));

        let firstAppClosed = false;
        const app = await launchDirectTestApp(userDataDir, badConfig, {
            writeConfig: false,
        });

        try {
            // Answer the launch cert prompt directly. If external expired.badssl.com
            // transiently drops the TCP connection before TLS cert inspection, reload
            // the server view once so the certificate error dialog appears.
            const promptAppeared = await expect.poll(
                () => isMessageModalOpen(app),
                {timeout: 20_000},
            ).toBe(true).then(() => true).catch(() => false);
            if (!promptAppeared && !isMessageModalOpen(app)) {
                // Keep certificateErrorCallbacks intact so a late initial prompt that
                // opens concurrently with the reload is deduplicated by
                // handleAppCertificateError instead of queueing a second modal.
                await app.evaluate(() => {
                    const refs = (global as any).__e2eTestRefs;
                    const server = refs?.ServerManager?.getAllServers?.().find((s: {name: string}) => s.name === 'Expired Cert');
                    if (!server) {
                        return;
                    }
                    for (const view of refs.ViewManager?.getViewsByServerId?.(server.id) ?? []) {
                        refs.WebContentsManager?.getView?.(view.id)?.reload?.();
                    }
                });
            }
            await answerMessageModal(app, 0, 45_000); // More Details
            await answerMessageModal(app, 0, 45_000); // Trust Insecure Certificate

            const certificateStorePath = path.join(userDataDir, 'certificate.json');

            // Trust is applied synchronously the instant "Trust Insecure Certificate"
            // is clicked, so certificate.json appears quickly. Check it on its own so a
            // failure here means the modal answering broke, not the network reload.
            await expect.poll(() => fs.existsSync(certificateStorePath), {
                timeout: 15_000,
                message: 'Trusted certificate should persist to certificate.json',
            }).toBe(true);

            const certificateStore = JSON.parse(fs.readFileSync(certificateStorePath, 'utf-8')) as Record<string, unknown>;
            expect(Object.keys(certificateStore).length).toBeGreaterThan(0);

            // Trust triggers a reload of expired.badssl, which clears the ErrorView once
            // it loads; that depends on the live network, so give it its own longer poll.
            await expect.poll(() => {
                const mainWindow = app.windows().find((window) => window.url().includes('index'));
                return mainWindow?.$('.ErrorView');
            }, {
                timeout: 45_000,
                message: 'ErrorView should clear after trusting the certificate',
            }).toBeNull();

            await closeElectronApp(app, userDataDir);
            firstAppClosed = true;

            // Relaunch on whatever the app itself persisted: the server entry must
            // survive the reloadServer above, and certificate.json must carry the
            // trust decision across restarts.
            const relaunchedApp = await launchDirectTestApp(userDataDir, badConfig, {
                writeConfig: false,
            });
            try {
                // System-clock changes (MM-T2631 step 1) are not automatable; expired.badssl.com
                // is the stand-in. The relaunch proves trust persisted — a new untrusted cert
                // would prompt again and ErrorView would reappear.
                await expect.poll(async () => {
                    try {
                        const serverMap = await buildServerMap(relaunchedApp);
                        const entry = serverMap['Expired Cert']?.[0];
                        if (!entry) {
                            return '';
                        }
                        return await entry.win.url();
                    } catch (error) {
                        if (isTransientEvaluateError(error) || isTransientNavigationError(error)) {
                            return '';
                        }
                        throw error;
                    }
                }, {
                    timeout: 45_000,
                    message: 'Relaunch after trust must load expired.badssl.com without a new cert prompt',
                }).toMatch(/^https:\/\/expired\.badssl\.com(?:\/|$)/);

                const mainWindow = relaunchedApp.windows().find((window) => window.url().includes('index'));
                expect(mainWindow, 'Main window must exist after relaunch').toBeDefined();
                expect(await mainWindow!.$('.ErrorView')).toBeNull();
                expect(fs.existsSync(certificateStorePath), 'Trusted certificate store must survive relaunch').toBe(true);
            } finally {
                await closeElectronAppFast(relaunchedApp, userDataDir);
            }
        } finally {
            if (!firstAppClosed) {
                await closeElectronAppFast(app, userDataDir);
            }
        }
    },
);
