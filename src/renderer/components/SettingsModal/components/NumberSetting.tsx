// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import classNames from 'classnames';
import React, {useState, useCallback} from 'react';

import Input, {SIZE} from 'renderer/components/Input';

import './NumberSetting.scss';

type Props = {
    id: string;
    label: React.ReactNode;
    value?: number;
    onSave: (key: string, value?: number) => void;
    subLabel?: React.ReactNode;
    min?: number;
    max?: number;
    step?: number;
    bottomBorder?: boolean;
    defaultValue?: number;
    allowUndefinedValue?: boolean;
    emptyValue?: number;
    error?: string;
};

export default function NumberSetting({
    id,
    onSave,
    label,
    value: propValue,
    subLabel,
    min,
    max,
    step = 1,
    bottomBorder,
    defaultValue,
    allowUndefinedValue,
    emptyValue,
    error,
}: Props) {
    let initialValue = allowUndefinedValue ? propValue : propValue ?? defaultValue;
    if (allowUndefinedValue && initialValue === emptyValue) {
        initialValue = undefined;
    }
    const [text, setText] = useState(initialValue?.toString() ?? '');

    const handleChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        setText(event.target.value);

        if (event.target.validity.badInput) {
            return;
        }
        if (event.target.value === '') {
            if (allowUndefinedValue) {
                onSave(id, emptyValue);
            }
            return;
        }
        onSave(id, Number(event.target.value));
    }, [allowUndefinedValue, emptyValue, id, onSave]);

    const handleBlur = useCallback((event: React.FocusEvent<HTMLInputElement>) => {
        if (allowUndefinedValue && emptyValue !== undefined && event.target.value !== '' && Number(event.target.value) === emptyValue) {
            setText('');
        }
    }, [allowUndefinedValue, emptyValue]);

    return (
        <div className={classNames('NumberSetting', {'NumberSetting-bottomBorder': bottomBorder})}>
            <h3 className='NumberSetting__heading'>
                {label}
            </h3>
            {subLabel && <div className='NumberSetting__label'>
                {subLabel}
            </div>}
            <Input
                id={`numberSetting_${id}`}
                type='number'
                value={text}
                onChange={handleChange}
                onBlur={handleBlur}
                min={min}
                max={max}
                step={step}
                inputSize={SIZE.MEDIUM}
                hasError={Boolean(error)}
            />
            {error && (
                <div
                    id={`numberSettingError_${id}`}
                    className='NumberSetting__error'
                >
                    <i className='icon icon-alert-circle-outline'/>
                    <span>{error}</span>
                </div>
            )}
        </div>
    );
}
