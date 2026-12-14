// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {shell, app, clipboard, type MenuItemConstructorOptions} from 'electron';
import {transports} from 'electron-log';

import Config from 'common/config';
import {DEFAULT_EE_REPORT_PROBLEM_LINK, DEFAULT_TE_REPORT_PROBLEM_LINK} from 'common/constants';
import {Logger} from 'common/log';
import ServerManager from 'common/servers/serverManager';
import {isHttpLink} from 'common/utils/url';
import Diagnostics from 'main/diagnostics';
import {localizeMessage} from 'main/i18nManager';
import UpdateManager from 'main/updateNotifier';
import {openExternalSafely} from 'main/utils';

const log = new Logger('Help');

export default function createHelpMenu(): MenuItemConstructorOptions {
    const submenu: MenuItemConstructorOptions[] = [];
    if (Config.canUpgrade) {
        submenu.push({
            label: localizeMessage({id: 'main.menus.app.help.checkForUpdates', defaultMessage: 'Check for Updates'}),
            click() {
                UpdateManager.checkForUpdates(true);
            },
        });
        submenu.push({type: 'separator'});
    }

    const serverId = ServerManager.getCurrentServerId();
    const currentServer = serverId ? ServerManager.getServer(serverId) : undefined;
    const currentRemoteInfo = currentServer ? ServerManager.getRemoteInfo(currentServer.id) : undefined;
    const helpLink = currentRemoteInfo?.helpLink ?? Config.helpLink;
    if (isHttpLink(helpLink)) {
        submenu.push({
            label: localizeMessage({id: 'main.menus.app.help.userGuide', defaultMessage: 'User Guide'}),
            click() {
                openExternalSafely(helpLink);
            },
        });
    } else if (helpLink) {
        log.debug('createHelpMenu', 'not rendering user guide link, link is invalid');
    }
    const academyLink = Config.academyLink;
    if (isHttpLink(academyLink)) {
        submenu.push({
            label: localizeMessage({id: 'main.menus.app.help.academy', defaultMessage: 'Mattermost Academy'}),
            click() {
                openExternalSafely(academyLink);
            },
        });
    } else if (academyLink) {
        log.debug('createHelpMenu', 'not rendering academy link, link is invalid');
    }
    submenu.push({type: 'separator'});

    submenu.push({
        id: 'Show logs',
        label: localizeMessage({id: 'main.menus.app.help.ShowLogs', defaultMessage: 'Show Logs'}),
        click() {
            shell.showItemInFolder(transports.file.getFile().path);
        },
    });

    submenu.push({
        id: 'diagnostics',
        label: localizeMessage({id: 'main.menus.app.help.RunDiagnostics', defaultMessage: 'Run Diagnostics'}),
        click() {
            Diagnostics.run();
        },
    });

    let reportProblemLink = currentRemoteInfo?.reportProblemLink;
    if (!reportProblemLink) {
        switch (currentRemoteInfo?.licenseSku) {
        case 'enterprise':
        case 'professional':
            reportProblemLink = DEFAULT_EE_REPORT_PROBLEM_LINK;
            break;
        default:
            reportProblemLink = DEFAULT_TE_REPORT_PROBLEM_LINK;
            break;
        }
    }
    if (isHttpLink(reportProblemLink)) {
        submenu.push({
            label: localizeMessage({id: 'main.menus.app.help.reportProblem', defaultMessage: 'Report a Problem'}),
            click() {
                openExternalSafely(reportProblemLink!);
            },
        });
    } else if (reportProblemLink) {
        log.debug('createHelpMenu', 'not rendering report a problem link, link is invalid');
    }
    submenu.push({type: 'separator'});

    // eslint-disable-next-line no-undef
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore
    const hashVersion: string | false = __HASH_VERSION__;
    const version = hashVersion ? localizeMessage({id: 'main.menus.app.help.versionString.desktop.commit', defaultMessage: 'Desktop App Version {version} commit: {hashVersion}'}, {
        version: app.getVersion(),
        hashVersion,
    }) : localizeMessage({id: 'main.menus.app.help.versionString.desktop', defaultMessage: 'Desktop App Version {version}'}, {
        version: app.getVersion(),
    });
    submenu.push({
        label: version,
        click() {
            clipboard.writeText(version).catch((err) => {
                log.error('Failed to copy the version', {err});
            });
        },
    });

    ServerManager.getOrderedServers().forEach((server) => {
        submenu.push({
            label: server.name,
            enabled: false,
        });
        const version = ServerManager.getRemoteInfo(server.id)?.serverVersion;
        const versionLabel = version === undefined ? localizeMessage({id: 'main.menus.app.help.versionString.server.unavailable', defaultMessage: 'Server Version Unavailable'}) : localizeMessage({id: 'main.menus.app.help.versionString.server', defaultMessage: 'Server Version {version}'}, {version});
        submenu.push({
            label: `    ${versionLabel}`,
            enabled: version !== undefined,
            click() {
                if (version) {
                    clipboard.writeText(versionLabel).catch((err) => {
                        log.error('Failed to copy the server version', {err});
                    });
                }
            },
        });
    });

    return {id: 'help', label: localizeMessage({id: 'main.menus.app.help', defaultMessage: 'Hel&p'}), submenu};
}
