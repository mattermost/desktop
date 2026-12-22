// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import createCache from '@emotion/cache';
import type {EmotionCache} from '@emotion/react';
import {CacheProvider} from '@emotion/react';
import classNames from 'classnames';
import React, {useEffect, useRef, useState, useCallback} from 'react';
import {FormattedMessage, useIntl} from 'react-intl';

import {Modal} from 'renderer/components/Modal';

import type {CurrentConfig, LocalConfiguration} from 'types/config';
import type {SaveQueueItem, SettingsDefinition, SettingsSaveError} from 'types/settings';

import generateDefinition from './definition';

import './SettingsModal.scss';

enum SavingState {
    SAVING = 1,
    SAVED,
    NOT_SAVED,
    DONE
}

type SaveErrors = Partial<Record<keyof CurrentConfig, string>>;

export default function SettingsModal({
    onClose,
}: {
    onClose: () => void;
}) {
    const intl = useIntl();

    const saveQueue = useRef<SaveQueueItem[]>([]);
    const saveTimeout = useRef<NodeJS.Timeout>();
    const resetDebounce = useRef<boolean>(false);
    const saveErrors = useRef<SaveErrors>({});

    const [savingState, setSavingState] = useState<SavingState>(SavingState.DONE);
    const [selectedCategory, setSelectedCategory] = useState<string>();
    const [config, setConfig] = useState<LocalConfiguration>();
    const [definition, setDefinition] = useState<SettingsDefinition>();
    const [cache, setCache] = useState<EmotionCache>();
    const [errors, setErrors] = useState<SaveErrors>({});

    const updateErrors = useCallback((update: (current: SaveErrors) => SaveErrors) => {
        saveErrors.current = update(saveErrors.current);
        setErrors(saveErrors.current);
    }, []);

    const getConfig = useCallback(() => {
        window.desktop.getLocalConfiguration().then((result) => {
            setConfig(result);
        });
    }, []);

    // The listeners registered on mount outlive the first render, so they read
    // intl through a ref.
    const intlRef = useRef(intl);
    intlRef.current = intl;
    const getDefinition = useCallback(() => {
        return generateDefinition(intlRef.current).then((result) => {
            setDefinition(result);
            return result;
        });
    }, []);

    const firstIntl = useRef(intl);
    useEffect(() => {
        if (intl !== firstIntl.current) {
            getDefinition();
        }
    }, [intl, getDefinition]);

    const setSavingStateToDone = useCallback(() => {
        resetDebounce.current = false;
        setSavingState((state) => (state === SavingState.SAVED ? SavingState.DONE : state));
    }, []);

    const resetSaveState = useCallback(() => {
        if (resetDebounce.current) {
            return;
        }
        resetDebounce.current = true;
        setTimeout(setSavingStateToDone, 2000);
    }, [setSavingStateToDone]);

    const updateConfiguration = useCallback(() => {
        if (Object.keys(saveErrors.current).length) {
            setSavingState(SavingState.NOT_SAVED);
        } else if (saveQueue.current.length === 0) {
            setSavingState(SavingState.SAVED);
            resetSaveState();
        }
        getConfig();
        getDefinition();
    }, [getConfig, getDefinition, resetSaveState]);

    const handleSaveErrors = useCallback((items: SaveQueueItem[], rejected: SettingsSaveError[]) => {
        updateErrors((current) => {
            const next = {...current};
            items.forEach(({key}) => delete next[key]);
            rejected.forEach(({key, message}) => {
                next[key] = message;
            });
            return next;
        });
        if (rejected.length) {
            setSavingState(SavingState.NOT_SAVED);
        }
    }, [updateErrors]);

    const sendSave = useCallback(() => {
        clearTimeout(saveTimeout.current);
        saveTimeout.current = undefined;
        const items = saveQueue.current.splice(0, saveQueue.current.length);
        if (!items.length) {
            return;
        }
        window.desktop.updateConfiguration(items).then((rejected) => handleSaveErrors(items, rejected));
    }, [handleSaveErrors]);

    const processSaveQueue = useCallback(() => {
        if (saveTimeout.current) {
            return;
        }

        saveTimeout.current = setTimeout(sendSave, 500);
    }, [sendSave]);

    const save = useCallback((key: keyof CurrentConfig, data: CurrentConfig[keyof CurrentConfig]) => {
        saveQueue.current.push({
            key,
            data,
        });
        updateErrors((current) => {
            const next = {...current};
            delete next[key];
            return next;
        });
        setSavingState(SavingState.SAVING);
        processSaveQueue();
    }, [processSaveQueue, updateErrors]);

    const handleExited = useCallback(() => {
        sendSave();
        onClose();
    }, [sendSave, onClose]);

    useEffect(() => {
        window.desktop.getNonce().then((nonce) => {
            setCache(createCache({
                key: 'react-select-cache',
                nonce,
            }));
        });

        window.desktop.onReloadConfiguration(updateConfiguration);

        getDefinition().then((definition) => {
            setSelectedCategory(Object.keys(definition)[0]);
        });
        getConfig();
    }, []);

    let savingText;
    if (savingState === SavingState.SAVING) {
        savingText = (
            <div className='SettingsModal__saving'>
                <i className='icon-spinner'/>
                <FormattedMessage
                    id='renderer.components.settingsPage.saving'
                    defaultMessage='Saving…'
                />
            </div>
        );
    } else if (savingState === SavingState.NOT_SAVED) {
        savingText = (
            <div className='SettingsModal__saving SettingsModal__saving___error'>
                <i className='icon-alert-circle-outline'/>
                <FormattedMessage
                    id='renderer.components.settingsPage.changesNotSaved'
                    defaultMessage='Changes not saved'
                    description='Shown in the Settings header when a changed setting was rejected; the reason is shown under that setting.'
                />
            </div>
        );
    } else if (savingState === SavingState.SAVED) {
        savingText = (
            <div className='SettingsModal__saving'>
                <i className='icon-check'/>
                <FormattedMessage
                    id='renderer.components.settingsPage.changesSaved'
                    defaultMessage='Changes saved'
                />
            </div>
        );
    }

    if (!cache) {
        return null;
    }

    return (
        <CacheProvider value={cache}>
            <Modal
                id='settingsModal'
                className='SettingsModal'
                show={Boolean(config && definition && selectedCategory)}
                onExited={handleExited}
                modalHeaderText={
                    <FormattedMessage
                        id='renderer.components.settingsPage.header'
                        defaultMessage='Desktop App Settings'
                    />
                }
                autoCloseOnConfirmButton={false}
                headerContent={savingText}
                bodyDivider={true}
                bodyPadding={false}
            >
                <div className='SettingsModal__sidebar'>
                    {definition && Object.entries(definition).map(([id, category]) => (
                        <button
                            id={`settingCategoryButton-${id}`}
                            key={id}
                            className={classNames('SettingsModal__category', {selected: id === selectedCategory})}
                            onClick={() => setSelectedCategory(id)}
                        >
                            <i className={`icon icon-${category.icon}`}/>
                            {category.title}
                        </button>
                    ))}
                </div>
                <div className='SettingsModal__content'>
                    {(config && definition && selectedCategory) && definition[selectedCategory].settings.map((setting) => (setting.condition ?? true) && (
                        <setting.component
                            key={setting.id}
                            id={setting.id}
                            onSave={save}
                            value={config[setting.id]}
                            error={errors[setting.id]}
                            {...setting.props}
                        />
                    ))}
                </div>
            </Modal>
        </CacheProvider>
    );
}
