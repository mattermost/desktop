// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import React from 'react';
import type {IntlShape} from 'react-intl';
import {FormattedMessage, injectIntl} from 'react-intl';

import {URLValidationStatus} from 'common/utils/constants';
import Input, {SIZE, STATUS} from 'renderer/components/Input';
import {Modal} from 'renderer/components/Modal';
import Toggle from 'renderer/components/Toggle';

import type {UniqueServer} from 'types/config';
import type {Permissions} from 'types/permissions';
import type {URLValidationResult} from 'types/server';

import './NewServerModal.scss';

type Props = {
    onClose: () => void;
    onSave?: (server: UniqueServer, permissions?: Permissions) => void;
    server?: UniqueServer;
    permissions?: Permissions;
    editMode?: boolean;
    show?: boolean;
    currentOrder?: number;
    intl: IntlShape;
    prefillURL?: string;
    unremoveable?: boolean;
};

type State = {
    serverName: string;
    serverUrl: string;
    serverId?: string;
    serverOrder: number;
    saveStarted: boolean;
    validationStarted: boolean;
    validationResult?: URLValidationResult;
    permissions: Permissions;
    cameraDisabled: boolean;
    microphoneDisabled: boolean;
    appName: string;
    trustedEmbeddedOrigins: string[];
    trustedEmbeddedOriginInput: string;
    trustedEmbeddedOriginError: string;
    showTrustedEmbeddedOrigins: boolean;
}

class NewServerModal extends React.PureComponent<Props, State> {
    wasShown?: boolean;
    serverUrlInputRef?: HTMLInputElement;
    validationTimeout?: NodeJS.Timeout;
    mounted: boolean;

    constructor(props: Props) {
        super(props);

        this.wasShown = false;
        this.mounted = false;
        this.state = {
            serverName: '',
            serverUrl: '',
            serverOrder: props.currentOrder || 0,
            saveStarted: false,
            validationStarted: false,
            permissions: {},
            cameraDisabled: false,
            microphoneDisabled: false,
            appName: '',
            trustedEmbeddedOrigins: [],
            trustedEmbeddedOriginInput: '',
            trustedEmbeddedOriginError: '',
            showTrustedEmbeddedOrigins: false,
        };
    }

    componentDidMount(): void {
        this.mounted = true;
    }

    componentWillUnmount(): void {
        this.mounted = false;
    }

    componentDidUpdate(prevProps: Readonly<Props>): void {
        if (this.props.prefillURL && this.props.prefillURL !== prevProps.prefillURL) {
            this.setState({serverUrl: this.props.prefillURL});
            this.validateServerURL(this.props.prefillURL);
        }
    }

    initializeOnShow = async () => {
        const cameraDisabled = window.process.platform === 'win32' && await window.desktop.getMediaAccessStatus('camera') !== 'granted';
        const microphoneDisabled = window.process.platform === 'win32' && await window.desktop.getMediaAccessStatus('microphone') !== 'granted';
        const {name: appName} = await window.desktop.getVersion();

        this.setState({
            serverName: this.props.server ? this.props.server.name : '',
            serverUrl: this.props.server ? this.props.server.url : '',
            serverId: this.props.server?.id,
            saveStarted: false,
            validationStarted: false,
            validationResult: undefined,
            permissions: this.props.permissions ?? {},
            cameraDisabled,
            microphoneDisabled,
            appName,
            trustedEmbeddedOrigins: this.props.server?.trustedEmbeddedOrigins ?? [],
            trustedEmbeddedOriginInput: '',
            trustedEmbeddedOriginError: '',
            showTrustedEmbeddedOrigins: false,
        });

        if (this.props.editMode && this.props.server) {
            this.validateServerURL(this.props.server.url);
        }
    };

    handleServerNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        this.setState({
            serverName: e.target.value,
        });
    };

    handleServerUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const serverUrl = e.target.value;
        this.setState({serverUrl, validationResult: undefined});
        this.validateServerURL(serverUrl);
    };

    handleChangePermission = (permissionKey: string) => {
        return (e: React.ChangeEvent<HTMLInputElement>) => {
            this.setState({
                permissions: {
                    ...this.state.permissions,
                    [permissionKey]: {
                        allowed: e.target.checked,
                        alwaysDeny: e.target.checked ? undefined : true,
                    },
                },
            });
        };
    };

    toggleTrustedEmbeddedOrigins = () => {
        this.setState((prevState) => ({
            showTrustedEmbeddedOrigins: !prevState.showTrustedEmbeddedOrigins,
            trustedEmbeddedOriginError: '',
        }));
    };

    handleTrustedEmbeddedOriginInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        this.setState({
            trustedEmbeddedOriginInput: e.target.value,
            trustedEmbeddedOriginError: '',
        });
    };

    handleAddTrustedEmbeddedOrigin = () => {
        const raw = this.state.trustedEmbeddedOriginInput.trim();
        if (!raw) {
            return;
        }

        try {
            const parsed = new URL(raw);
            const origin = parsed.origin;
            if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !origin || origin === 'null') {
                this.setState({
                    trustedEmbeddedOriginError: this.props.intl.formatMessage({
                        id: 'renderer.components.newServerModal.trustedOriginInvalid',
                        defaultMessage: 'Enter a valid http or https origin (e.g. https://docs.example.com).',
                    }),
                });
                return;
            }

            const nextOrigins = this.state.trustedEmbeddedOrigins.includes(origin) ? this.state.trustedEmbeddedOrigins : [...this.state.trustedEmbeddedOrigins, origin];

            this.setState({
                trustedEmbeddedOrigins: nextOrigins,
                trustedEmbeddedOriginInput: '',
                trustedEmbeddedOriginError: '',
            });
        } catch {
            this.setState({
                trustedEmbeddedOriginError: this.props.intl.formatMessage({
                    id: 'renderer.components.newServerModal.trustedOriginInvalid',
                    defaultMessage: 'Enter a valid http or https origin (e.g. https://docs.example.com).',
                }),
            });
        }
    };

    handleRemoveTrustedEmbeddedOrigin = (originToRemove: string) => {
        this.setState((prevState) => ({
            trustedEmbeddedOrigins: prevState.trustedEmbeddedOrigins.filter((origin) => origin !== originToRemove),
        }));
    };

    validateServerURL = (serverUrl: string) => {
        clearTimeout(this.validationTimeout as unknown as number);
        this.validationTimeout = setTimeout(() => {
            if (!this.mounted) {
                return;
            }
            const currentTimeout = this.validationTimeout;
            this.setState({validationStarted: true});
            window.desktop.validateServerURL(serverUrl, this.props.server?.id).then((validationResult) => {
                if (!this.mounted) {
                    return;
                }
                if (currentTimeout !== this.validationTimeout) {
                    return;
                }
                this.setState({validationResult, validationStarted: false, serverUrl: validationResult.validatedURL ?? serverUrl, serverName: this.state.serverName ? this.state.serverName : validationResult.serverName ?? ''});
                if (validationResult.status === URLValidationStatus.MagicLink && !this.props.editMode) {
                    this.save();
                }
            });
        }, 1000);
    };

    isServerURLErrored = () => {
        return this.state.validationResult?.status === URLValidationStatus.Invalid ||
            this.state.validationResult?.status === URLValidationStatus.Missing;
    };

    getServerURLMessage = () => {
        if (this.state.validationStarted) {
            return {
                type: STATUS.INFO,
                value: this.props.intl.formatMessage({
                    id: 'renderer.components.newServerModal.validating',
                    defaultMessage: 'Validating…',
                }),
            };
        }

        if (!this.state.validationResult) {
            return null;
        }

        switch (this.state.validationResult?.status) {
        case URLValidationStatus.Missing:
            return {
                type: STATUS.ERROR,
                value: this.props.intl.formatMessage({
                    id: 'renderer.components.newServerModal.error.urlRequired',
                    defaultMessage: 'URL is required.',
                }),
            };
        case URLValidationStatus.Invalid:
            return {
                type: STATUS.ERROR,
                value: this.props.intl.formatMessage({
                    id: 'renderer.components.newServerModal.error.urlIncorrectFormatting',
                    defaultMessage: 'URL is not formatted correctly.',
                }),
            };
        case URLValidationStatus.URLExists:
            return {
                type: STATUS.WARNING,
                value: this.props.intl.formatMessage({
                    id: 'renderer.components.newServerModal.error.serverUrlExists',
                    defaultMessage: 'A server named "{serverName}" with the same URL already exists.',
                }, {
                    serverName: this.state.validationResult.existingServerName,
                }),
            };
        case URLValidationStatus.Insecure:
            return {
                type: STATUS.WARNING,
                value: this.props.intl.formatMessage({
                    id: 'renderer.components.newServerModal.warning.insecure',
                    defaultMessage: 'Your server URL is potentially insecure. For best results, use a URL with the HTTPS protocol.',
                }),
            };
        case URLValidationStatus.NotMattermost:
            return {
                type: STATUS.WARNING,
                value: this.props.intl.formatMessage({
                    id: 'renderer.components.newServerModal.warning.notMattermost',
                    defaultMessage: 'The server URL provided does not appear to point to a valid Mattermost server. Please verify the URL and check your connection.',
                }),
            };
        case URLValidationStatus.URLNotMatched:
            return {
                type: STATUS.WARNING,
                value: this.props.intl.formatMessage({
                    id: 'renderer.components.newServerModal.warning.urlNotMatched',
                    defaultMessage: 'The server URL does not match the configured Site URL on your Mattermost server. Server version: {serverVersion}',
                }, {
                    serverVersion: this.state.validationResult.serverVersion,
                }),
            };
        case URLValidationStatus.URLUpdated:
            return {
                type: STATUS.INFO,
                value: this.props.intl.formatMessage({
                    id: 'renderer.components.newServerModal.warning.urlUpdated',
                    defaultMessage: 'The server URL provided has been updated to match the configured Site URL on your Mattermost server. Server version: {serverVersion}',
                }, {
                    serverVersion: this.state.validationResult.serverVersion,
                }),
            };
        case URLValidationStatus.BasicAuthRequired:
            return {
                type: STATUS.WARNING,
                value: this.props.intl.formatMessage({
                    id: 'renderer.components.configureServer.error.basicAuthRequired',
                    defaultMessage: 'This server requires basic authentication. You will be prompted to enter your username and password when you connect to the server.',
                }),
            };
        case URLValidationStatus.PreAuthRequired:
            return {
                type: STATUS.WARNING,
                value: this.props.intl.formatMessage({
                    id: 'renderer.components.configureServer.error.preAuthRequired',
                    defaultMessage: 'This server requires an authentication secret. You will be prompted to enter it when you connect to the server.',
                }),
            };
        case URLValidationStatus.ClientCertRequired:
            return {
                type: STATUS.WARNING,
                value: this.props.intl.formatMessage({
                    id: 'renderer.components.configureServer.error.clientCertRequired',
                    defaultMessage: 'This server requires that you select a certificate. You will be prompted to select a certificate when you connect to the server.',
                }),
            };
        }

        return {
            type: STATUS.SUCCESS,
            value: this.props.intl.formatMessage({
                id: 'renderer.components.newServerModal.success.ok',
                defaultMessage: 'Server URL is valid. Server version: {serverVersion}',
            }, {
                serverVersion: this.state.validationResult.serverVersion,
            }),
        };
    };

    openNotificationPrefs = () => {
        window.desktop.openNotificationPreferences();
    };

    openWindowsCameraPrefs = () => {
        window.desktop.openWindowsCameraPreferences();
    };

    openWindowsMicrophonePrefs = () => {
        window.desktop.openWindowsMicrophonePreferences();
    };

    getServerNameMessage = () => {
        if (!this.state.validationResult) {
            return null;
        }

        if (!this.state.serverName.length) {
            return {
                type: STATUS.ERROR,
                value: this.props.intl.formatMessage({
                    id: 'renderer.components.newServerModal.error.nameRequired',
                    defaultMessage: 'Name is required.',
                }),
            };
        }
        return null;
    };

    save = () => {
        if (this.state.trustedEmbeddedOriginInput.trim().length > 0) {
            this.setState({
                trustedEmbeddedOriginError: this.props.intl.formatMessage({
                    id: 'renderer.components.newServerModal.trustedOriginPending',
                    defaultMessage: 'Add or clear the pending trusted origin before saving.',
                }),
            });
            return;
        }

        if (this.props.editMode && this.props.server?.isPredefined) {
            this.setState({
                saveStarted: true,
            }, () => {
                this.props.onSave?.({
                    ...this.props.server!,
                    trustedEmbeddedOrigins: this.state.trustedEmbeddedOrigins,
                }, this.state.permissions);
            });
        } else {
            if (!this.state.validationResult) {
                return;
            }

            if (this.isServerURLErrored()) {
                return;
            }

            this.setState({
                saveStarted: true,
            }, () => {
                this.props.onSave?.({
                    url: this.state.serverUrl,
                    name: this.state.serverName,
                    id: this.state.serverId,
                    trustedEmbeddedOrigins: this.state.trustedEmbeddedOrigins,
                }, this.state.permissions);
            });
        }
    };

    getSaveButtonLabel() {
        if (this.props.editMode) {
            return (
                <FormattedMessage
                    id='label.save'
                    defaultMessage='Save'
                />
            );
        }
        return (
            <FormattedMessage
                id='label.add'
                defaultMessage='Add'
            />
        );
    }

    getModalTitle() {
        if (this.props.editMode) {
            return (
                <FormattedMessage
                    id='renderer.components.newServerModal.title.edit'
                    defaultMessage='Edit Server'
                />
            );
        }
        return (
            <FormattedMessage
                id='renderer.components.newServerModal.title.add'
                defaultMessage='Add Server'
            />
        );
    }

    render() {
        if (this.wasShown !== this.props.show && this.props.show) {
            this.initializeOnShow();
        }
        this.wasShown = this.props.show;

        const notificationValues = {
            appName: this.state.appName,
            link: (msg: React.ReactNode) => (
                <a
                    href='#'
                    onClick={this.openNotificationPrefs}
                >
                    {msg}
                </a>
            ),
        };

        const isPredefinedServer = Boolean(this.props.server?.isPredefined);
        const hasPendingTrustedOrigin = this.state.trustedEmbeddedOriginInput.trim().length > 0;

        return (
            <Modal
                show={this.props.show}
                id='newServerModal'
                className='NewServerModal'
                onExited={this.props.unremoveable ? () => {} : this.props.onClose}
                modalHeaderText={this.getModalTitle()}
                confirmButtonText={this.getSaveButtonLabel()}
                handleEnterKeyPress={this.save}
                handleConfirm={this.save}
                isConfirmDisabled={!this.state.serverName.length || !this.state.validationResult || this.isServerURLErrored() || hasPendingTrustedOrigin}
                handleCancel={this.props.onClose}
                bodyDivider={true}
                footerDivider={true}
            >
                <>
                    {!(this.props.editMode && isPredefinedServer) &&
                        <>
                            <Input
                                autoFocus={true}
                                id='serverUrlInput'
                                name='url'
                                type='text'
                                inputSize={SIZE.LARGE}
                                value={this.state.serverUrl}
                                onChange={this.handleServerUrlChange}
                                customMessage={this.getServerURLMessage() ?? ({
                                    type: STATUS.INFO,
                                    value: this.props.intl.formatMessage({
                                        id: 'renderer.components.newServerModal.serverURL.description',
                                        defaultMessage: 'The URL of your Mattermost server. Must start with http:// or https://.',
                                    }),
                                })}
                                placeholder={this.props.intl.formatMessage({
                                    id: 'renderer.components.newServerModal.serverURL',
                                    defaultMessage: 'Server URL',
                                })}
                            />
                            <Input
                                id='serverNameInput'
                                name='name'
                                type='text'
                                inputSize={SIZE.LARGE}
                                value={this.state.serverName}
                                onChange={this.handleServerNameChange}
                                customMessage={this.getServerNameMessage() ?? ({
                                    type: STATUS.INFO,
                                    value: this.props.intl.formatMessage({
                                        id: 'renderer.components.newServerModal.serverDisplayName.description',
                                        defaultMessage: 'The name of the server displayed on your desktop app tab bar.',
                                    }),
                                })}
                                placeholder={this.props.intl.formatMessage({
                                    id: 'renderer.components.newServerModal.serverDisplayName',
                                    defaultMessage: 'Server Display Name',
                                })}
                            />
                        </>
                    }
                    {this.props.editMode &&
                        <>
                            <hr/>
                            <h3 className='NewServerModal__permissions__title'>
                                <FormattedMessage
                                    id='renderer.components.newServerModal.permissions.title'
                                    defaultMessage='Permissions'
                                />
                            </h3>
                            <Toggle
                                isChecked={this.state.permissions.media?.allowed}
                                onChange={this.handleChangePermission('media')}
                            >
                                <i className='icon icon-microphone'/>
                                <div>
                                    <FormattedMessage
                                        id='renderer.components.newServerModal.permissions.microphoneAndCamera'
                                        defaultMessage='Microphone and Camera'
                                    />
                                    {this.state.cameraDisabled &&
                                        <small className='NewServerModal__toggle__description'>
                                            <FormattedMessage
                                                id='renderer.components.newServerModal.permissions.microphoneAndCamera.windowsCameraPermissions'
                                                defaultMessage='Camera is disabled in Windows Settings. Click <link>here</link> to open the Camera Settings.'
                                                values={{
                                                    link: (msg: React.ReactNode) => (
                                                        <a
                                                            href='#'
                                                            onClick={this.openWindowsCameraPrefs}
                                                        >
                                                            {msg}
                                                        </a>
                                                    ),
                                                }}
                                            />
                                        </small>
                                    }
                                    {this.state.microphoneDisabled &&
                                        <small className='NewServerModal__toggle__description'>
                                            <FormattedMessage
                                                id='renderer.components.newServerModal.permissions.microphoneAndCamera.windowsMicrophonePermissions'
                                                defaultMessage='Microphone is disabled in Windows Settings. Click <link>here</link> to open the Microphone Settings.'
                                                values={{
                                                    link: (msg: React.ReactNode) => (
                                                        <a
                                                            href='#'
                                                            onClick={this.openWindowsMicrophonePrefs}
                                                        >
                                                            {msg}
                                                        </a>
                                                    ),
                                                }}
                                            />
                                        </small>
                                    }
                                </div>
                            </Toggle>
                            <Toggle
                                isChecked={this.state.permissions.notifications?.allowed}
                                onChange={this.handleChangePermission('notifications')}
                            >
                                <i className='icon icon-bell-outline'/>
                                <div>
                                    <FormattedMessage
                                        id='renderer.components.newServerModal.permissions.notifications'
                                        defaultMessage='Notifications'
                                    />
                                    {window.process.platform === 'darwin' && this.state.appName &&
                                        <small className='NewServerModal__toggle__description'>
                                            <FormattedMessage
                                                id='renderer.components.newServerModal.permissions.notifications.mac'
                                                defaultMessage='You may also need to enable notifications for {appName} in macOS. <link>Open notification settings</link>.'
                                                values={notificationValues}
                                            />
                                        </small>
                                    }
                                    {window.process.platform === 'win32' && this.state.appName &&
                                        <small className='NewServerModal__toggle__description'>
                                            <FormattedMessage
                                                id='renderer.components.newServerModal.permissions.notifications.windows'
                                                defaultMessage='You may also need to enable notifications for {appName} in Windows. <link>Open notification settings</link>.'
                                                values={notificationValues}
                                            />
                                        </small>
                                    }
                                </div>
                            </Toggle>
                            <Toggle
                                isChecked={this.state.permissions.geolocation?.allowed}
                                onChange={this.handleChangePermission('geolocation')}
                            >
                                <i className='icon icon-map-marker-outline'/>
                                <FormattedMessage
                                    id='renderer.components.newServerModal.permissions.geolocation'
                                    defaultMessage='Location'
                                />
                            </Toggle>
                            <Toggle
                                isChecked={this.state.permissions['display-capture']?.allowed}
                                onChange={this.handleChangePermission('display-capture')}
                            >
                                <i className='icon icon-monitor-share'/>
                                <FormattedMessage
                                    id='renderer.components.newServerModal.permissions.screenShare'
                                    defaultMessage='Screen Share'
                                />
                            </Toggle>
                            <hr/>
                            <div className='NewServerModal__trustedOrigins'>
                                <button
                                    type='button'
                                    className='btn btn-link'
                                    aria-expanded={this.state.showTrustedEmbeddedOrigins}
                                    onClick={this.toggleTrustedEmbeddedOrigins}
                                >
                                    {this.state.showTrustedEmbeddedOrigins ? (
                                        <FormattedMessage
                                            id='renderer.components.newServerModal.trustedOrigins.hide'
                                            defaultMessage='Hide Trusted Embedded Origins'
                                        />
                                    ) : (
                                        <FormattedMessage
                                            id='renderer.components.newServerModal.trustedOrigins.title'
                                            defaultMessage='Trusted Embedded Origins'
                                        />
                                    )}
                                </button>
                                {this.state.showTrustedEmbeddedOrigins && (
                                    <div>
                                        <div
                                            className='NewServerModal__trustedOriginsWarning'
                                            role='alert'
                                        >
                                            <FormattedMessage
                                                id='renderer.components.newServerModal.trustedOrigins.warning'
                                                defaultMessage='Warning: Allowlisting an origin disables the local/private network shield for this server, including loopback and RFC1918 hosts. Because this bypass runs before resourceType checks, it also grants script, XHR, and WebSocket access to internal services. Only add origins you fully trust.'
                                            />
                                        </div>
                                        {!isPredefinedServer && (
                                            <>
                                                <Input
                                                    type='text'
                                                    value={this.state.trustedEmbeddedOriginInput}
                                                    placeholder='https://docs.example.com'
                                                    onChange={this.handleTrustedEmbeddedOriginInputChange}
                                                    onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            e.stopPropagation();
                                                            this.handleAddTrustedEmbeddedOrigin();
                                                        }
                                                    }}
                                                />
                                                <button
                                                    type='button'
                                                    className='btn btn-tertiary'
                                                    onClick={this.handleAddTrustedEmbeddedOrigin}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            e.stopPropagation();
                                                        }
                                                    }}
                                                >
                                                    <FormattedMessage
                                                        id='label.add'
                                                        defaultMessage='Add'
                                                    />
                                                </button>
                                            </>
                                        )}
                                        {this.state.trustedEmbeddedOriginError && (
                                            <div className='error'>{this.state.trustedEmbeddedOriginError}</div>
                                        )}
                                        <ul>
                                            {this.state.trustedEmbeddedOrigins.map((origin) => (
                                                <li key={origin}>
                                                    <span>{origin}</span>
                                                    {!isPredefinedServer && (
                                                        <button
                                                            type='button'
                                                            onClick={() => this.handleRemoveTrustedEmbeddedOrigin(origin)}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter') {
                                                                    e.stopPropagation();
                                                                }
                                                            }}
                                                        >
                                                            <FormattedMessage
                                                                id='label.remove'
                                                                defaultMessage='Remove'
                                                            />
                                                        </button>
                                                    )}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                                {this.state.trustedEmbeddedOriginInput.trim().length > 0 && (
                                    <div className='error'>
                                        <FormattedMessage
                                            id='renderer.components.newServerModal.trustedOriginPending'
                                            defaultMessage='Add or clear the pending trusted origin before saving.'
                                        />
                                    </div>
                                )}
                            </div>
                        </>
                    }
                </>
            </Modal>
        );
    }
}

export default injectIntl(NewServerModal);
