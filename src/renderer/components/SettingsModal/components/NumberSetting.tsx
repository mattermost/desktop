// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import classNames from 'classnames';
import React, {useState, useCallback, useRef} from 'react';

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
}: Props) {
    let initialValue = allowUndefinedValue ? propValue : propValue ?? defaultValue;
    if (allowUndefinedValue && initialValue === emptyValue) {
        initialValue = undefined;
    }
    const [text, setText] = useState(initialValue?.toString() ?? '');
    const savedValue = useRef(initialValue);

    const save = useCallback((newValue?: number) => {
        savedValue.current = newValue;
        onSave(id, newValue);
    }, [id, onSave]);

    const isAllowed = useCallback((newValue: number) => {
        if (allowUndefinedValue && newValue === emptyValue) {
            return true;
        }
        return (min === undefined || newValue >= min) && (max === undefined || newValue <= max);
    }, [allowUndefinedValue, emptyValue, min, max]);

    const handleChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        setText(event.target.value);

        if (event.target.value === '') {
            if (allowUndefinedValue) {
                save(emptyValue);
            }
            return;
        }
        const newValue = parseInt(event.target.value, 10);
        if (!isNaN(newValue) && isAllowed(newValue)) {
            save(newValue);
        }
    }, [allowUndefinedValue, emptyValue, isAllowed, save]);

    const handleBlur = useCallback(() => {
        if (text === '' && allowUndefinedValue) {
            return;
        }
        const newValue = parseInt(text, 10);
        if (isNaN(newValue)) {
            setText(savedValue.current?.toString() ?? '');
            return;
        }
        if (isAllowed(newValue)) {
            return;
        }
        const clampedValue = min !== undefined && newValue < min ? min : max ?? newValue;
        setText(clampedValue.toString());
        save(clampedValue);
    }, [allowUndefinedValue, isAllowed, max, min, save, text]);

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
            />
        </div>
    );
}
