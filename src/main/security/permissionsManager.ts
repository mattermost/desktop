// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import type {
    FilesystemPermissionRequest,
    IpcMainInvokeEvent,
    MediaAccessPermissionRequest,
    OpenExternalPermissionRequest,
    PermissionRequest,
    WebContents} from 'electron';
import {
    app,
    ipcMain,
    systemPreferences,
} from 'electron';

import CallsWidgetWindow from 'app/callsWidgetWindow';
import MainWindow from 'app/mainWindow/mainWindow';
import MessageModal from 'app/mainWindow/modals/messageModal';
import WebContentsManager from 'app/views/webContentsManager';
import {
    GET_MEDIA_ACCESS_STATUS,
    OPEN_WINDOWS_CAMERA_PREFERENCES,
    OPEN_WINDOWS_MICROPHONE_PREFERENCES,
    UPDATE_PATHS,
} from 'common/communication';
import Config from 'common/config';
import {migratePermissions} from 'common/config/migrationPreferences';
import JsonFileManager from 'common/JsonFileManager';
import {Logger} from 'common/log';
import type {MattermostServer} from 'common/servers/MattermostServer';
import {defineMessages} from 'common/utils/messages';
import {isTrustedURL, parseURL} from 'common/utils/url';
import ViewManager from 'common/views/viewManager';
import {permissionsJson} from 'main/constants';
import {localizeMessage} from 'main/i18nManager';
import {openExternalSafely} from 'main/utils';

import type {Permissions} from 'types/permissions';

const log = new Logger('PermissionsManager');

// supported permission types
const supportedPermissionTypes = [
    'media',
    'geolocation',
    'notifications',
    'fullscreen',
    'openExternal',
    'clipboard-sanitized-write',
    'display-capture',
];

// permissions that require a dialog
const authorizablePermissionTypes = [
    'media',
    'geolocation',
    'notifications',
    'openExternal',
    'display-capture',
];

type PermissionsByOrigin = {
    [origin: string]: Permissions;
};

type PermissionRequestHandlerHandlerDetails = PermissionRequest & FilesystemPermissionRequest & MediaAccessPermissionRequest & OpenExternalPermissionRequest;

const permissionMessages = defineMessages({
    media: {
        id: 'main.permissionsManager.checkPermission.dialog.message.media',
        defaultMessage: '{appName} ({url}) would like to access the microphone and camera.',
    },
    geolocation: {
        id: 'main.permissionsManager.checkPermission.dialog.message.geolocation',
        defaultMessage: '{appName} ({url}) would like to access your location.',
    },
    notifications: {
        id: 'main.permissionsManager.checkPermission.dialog.message.notifications',
        defaultMessage: '{appName} ({url}) would like to send you notifications.',
    },
    openExternal: {
        id: 'main.permissionsManager.checkPermission.dialog.message.openExternal',
        defaultMessage: '{appName} ({url}) would like permission to open the following URL: {externalURL}',
    },
    'display-capture': {
        id: 'main.permissionsManager.checkPermission.dialog.message.display-capture',
        defaultMessage: '{appName} ({url}) would like to be able to view your screen.',
    },
});

const permissionDetails = defineMessages({
    media: {
        id: 'main.permissionsManager.checkPermission.dialog.detail.media',
        defaultMessage: '{appName} will use the microphone and camera for calls and voice messages. You can always change this later in your computer\'s settings.',
    },
    geolocation: {
        id: 'main.permissionsManager.checkPermission.dialog.detail.geolocation',
        defaultMessage: '{appName} will use the location for setting up your timezone. You can always change this later in your computer\'s settings.',
    },
    notifications: {
        id: 'main.permissionsManager.checkPermission.dialog.detail.notifications',
        defaultMessage: '{appName} will send you notifications for messages and calls. You can configure your notification preferences in Settings.',
    },
    openExternal: {
        id: 'main.permissionsManager.checkPermission.dialog.detail.openExternal',
        defaultMessage: '{appName} will open the requested link in an external application. If you do not trust this link, or do not recognize it, click Deny. You can always change this later in your computer\'s settings.',
    },
    'display-capture': {
        id: 'main.permissionsManager.checkPermission.dialog.detail.display-capture',
        defaultMessage: '{appName} will use this permission to share your screen for calls. You can always change this later in your computer\'s settings.',
    },
});

// Shown, untranslated, for a permission with no message of its own.
const unknownPermissionMessage = {id: '', defaultMessage: '{appName} ({url}) is requesting the "{permission}" permission.'};
const unknownPermissionDetail = {id: '', defaultMessage: 'Would you like to grant {appName} this permission?'};

export class PermissionsManager extends JsonFileManager<PermissionsByOrigin> {
    private inflightPermissionChecks: Map<string, Promise<boolean>>;

    constructor(file: string) {
        super(file);

        // JsonFileManager only falls back to {} when parsing fails, so a file containing `null` needs this too
        this.json = this.json ?? {};

        if (migratePermissions(this.json)) {
            this.writeToFile().catch((error) => {
                log.error('Failed to save the migrated permissions', {error});
            });
        }

        this.inflightPermissionChecks = new Map();

        ipcMain.on(OPEN_WINDOWS_CAMERA_PREFERENCES, this.openWindowsCameraPreferences);
        ipcMain.on(OPEN_WINDOWS_MICROPHONE_PREFERENCES, this.openWindowsMicrophonePreferences);
        ipcMain.handle(GET_MEDIA_ACCESS_STATUS, this.handleGetMediaAccessStatus);
    }

    handlePermissionRequest = async (
        webContents: WebContents,
        permission: string,
        callback: (granted: boolean) => void,
        details: PermissionRequestHandlerHandlerDetails,
    ) => {
        callback(await this.doPermissionRequest(
            webContents.id,
            permission,
            details,
        ));
    };

    getForServer = (server: MattermostServer): Permissions | undefined => {
        return this.getValue(server.url.origin);
    };

    setForServer = (server: MattermostServer, permissions: Permissions) => {
        if (permissions.media?.allowed && (process.platform === 'win32' || process.platform === 'darwin')) {
            this.checkMediaAccess('microphone');
            this.checkMediaAccess('camera');
        }

        return this.setValue(server.url.origin, permissions);
    };

    private checkMediaAccess = (mediaType: 'microphone' | 'camera') => {
        if (systemPreferences.getMediaAccessStatus(mediaType) !== 'granted') {
            // For windows, the user needs to enable these manually
            if (process.platform === 'win32') {
                log.warn(`${mediaType} access disabled in Windows settings`);
                return;
            }

            systemPreferences.askForMediaAccess(mediaType);
        }
    };

    doPermissionRequest = async (
        webContentsId: number,
        permission: string,
        details: PermissionRequestHandlerHandlerDetails,
    ) => {
        log.debug('doPermissionRequest', {webContentsId, permission});

        // is the requested permission type supported?
        if (!supportedPermissionTypes.includes(permission)) {
            return false;
        }

        // allow if the request is coming from the local renderer process instead of the remote one
        const mainWindow = MainWindow.get();
        if (mainWindow && webContentsId === mainWindow.webContents.id) {
            return true;
        }

        let url = details.requestingUrl;
        if (permission === 'media' && details.securityOrigin) {
            url = details.securityOrigin;
        }

        const parsedURL = parseURL(url);
        if (!parsedURL) {
            return false;
        }

        let serverURL: URL | undefined;
        let serverId: string | undefined;
        if (CallsWidgetWindow.isCallsWidget(webContentsId)) {
            serverURL = CallsWidgetWindow.getViewURL();
            if (CallsWidgetWindow.mainViewId) {
                serverId = ViewManager.getView(CallsWidgetWindow.mainViewId)?.serverId;
            }
        } else {
            const view = WebContentsManager.getViewByWebContentsId(webContentsId);
            if (!view) {
                return false;
            }
            serverURL = WebContentsManager.getServerURLByViewId(view.id);
            serverId = view.serverId;
        }

        if (!serverURL) {
            return false;
        }

        // For GPO servers, we always allow permissions since they are trusted
        const serverHref = serverURL.href;
        if (Config.registryData?.servers?.some((s) => parseURL(s.url)?.href === serverHref)) {
            return true;
        }

        // Exception for embedded videos such as YouTube
        // We still want to ask permission to do this though
        const isExternalFullscreen = permission === 'fullscreen' && parsedURL.origin !== serverURL.origin;
        const isTrustedEmbeddedMedia = permission === 'media' && this.isTrustedEmbeddedMediaOrigin(parsedURL, serverURL);
        const permissionOrigin = isTrustedEmbeddedMedia ? serverURL.origin : parsedURL.origin;
        const dialogOrigin = isTrustedEmbeddedMedia ? `${serverURL.origin} (via ${parsedURL.origin})` : parsedURL.origin;

        // is the requesting url trusted?
        if (!(isTrustedURL(parsedURL, serverURL) || (permission === 'media' && parsedURL.origin === serverURL.origin) || isTrustedEmbeddedMedia || isExternalFullscreen)) {
            return false;
        }

        // For certain permission types, we need to confirm with the user
        if (authorizablePermissionTypes.includes(permission) || isExternalFullscreen) {
            const currentPermission = this.json[permissionOrigin]?.[permission];

            // If previously allowed, just allow
            if (currentPermission?.allowed) {
                return true;
            }

            // If denied permanently, deny
            if (currentPermission?.alwaysDeny) {
                return false;
            }

            if (!mainWindow) {
                return false;
            }

            // Make sure we don't pop multiple dialogs for the same permission check
            const permissionKey = `${serverId}:${permissionOrigin}:${permission}`;
            if (this.inflightPermissionChecks.has(permissionKey)) {
                return this.inflightPermissionChecks.get(permissionKey)!;
            }

            const promise = new Promise<boolean>((resolve) => {
                if (process.env.NODE_ENV === 'test') {
                    resolve(false);
                    return;
                }

                // Show the dialog to ask the user
                MessageModal.showMessageModal({
                    title: localizeMessage({id: 'main.permissionsManager.checkPermission.dialog.title', defaultMessage: 'Permission Requested'}),
                    message: localizeMessage(permissionMessages[permission] ?? unknownPermissionMessage, {appName: app.name, url: dialogOrigin, permission, externalURL: details.externalURL}),
                    detail: localizeMessage(permissionDetails[permission] ?? unknownPermissionDetail, {appName: app.name}),
                    type: 'question',
                    buttons: [
                        localizeMessage({id: 'label.deny', defaultMessage: 'Deny'}),
                        localizeMessage({id: 'label.denyPermanently', defaultMessage: 'Deny Permanently'}),
                        localizeMessage({id: 'label.allow', defaultMessage: 'Allow'}),
                    ],
                    defaultId: 2,
                    cancelId: 0,
                }, {serverId}).then(({response}) => {
                    // Save their response
                    const newPermission = {
                        allowed: response === 2,
                        alwaysDeny: (response === 1) ? true : undefined,
                    };
                    this.json[permissionOrigin] = {
                        ...this.json[permissionOrigin],
                        [permission]: newPermission,
                    };
                    this.writeToFile();

                    this.inflightPermissionChecks.delete(permissionKey);

                    if (response < 2) {
                        resolve(false);
                    }

                    resolve(true);
                });
            });

            this.inflightPermissionChecks.set(permissionKey, promise);
            return promise;
        }

        // We've checked everything so we're okay to grant the remaining cases
        return true;
    };

    private isTrustedEmbeddedMediaOrigin = (requestURL: URL, serverURL: URL) => {
        return Config.data?.trustedEmbeddedMediaOrigins?.some((originPair) => {
            const serverOrigin = parseURL(originPair.serverOrigin);
            const embeddedOrigin = parseURL(originPair.embeddedOrigin);
            return serverOrigin?.origin === serverURL.origin && embeddedOrigin?.origin === requestURL.origin;
        }) ?? false;
    };

    private openWindowsCameraPreferences = () => openExternalSafely('ms-settings:privacy-webcam');
    private openWindowsMicrophonePreferences = () => openExternalSafely('ms-settings:privacy-microphone');
    private handleGetMediaAccessStatus = (event: IpcMainInvokeEvent, mediaType: 'microphone' | 'camera' | 'screen') => systemPreferences.getMediaAccessStatus(mediaType);
}

let permissionsManager = new PermissionsManager(permissionsJson);

ipcMain.on(UPDATE_PATHS, () => {
    ipcMain.removeAllListeners(OPEN_WINDOWS_CAMERA_PREFERENCES);
    ipcMain.removeAllListeners(OPEN_WINDOWS_MICROPHONE_PREFERENCES);
    ipcMain.removeHandler(GET_MEDIA_ACCESS_STATUS);
    permissionsManager = new PermissionsManager(permissionsJson);
});

export default permissionsManager;
