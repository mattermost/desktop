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

function parse(text: string) {
    const value = Number(text);
    if (text === '' || !Number.isInteger(value)) {
        return undefined;
    }
    return value;
}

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

    const clamp = useCallback((newValue: number) => {
        if (allowUndefinedValue && newValue === emptyValue) {
            return newValue;
        }
        if (min !== undefined && newValue < min) {
            return min;
        }
        if (max !== undefined && newValue > max) {
            return max;
        }
        return newValue;
    }, [allowUndefinedValue, emptyValue, min, max]);

    // Save the clamped value immediately, since the modal can close without a blur,
    // but leave the text alone until blur so typing isn't overridden.
    const handleChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        setText(event.target.value);

        if (event.target.value === '') {
            if (allowUndefinedValue) {
                save(emptyValue);
            }
            return;
        }
        const newValue = parse(event.target.value);
        if (newValue !== undefined) {
            save(clamp(newValue));
        }
    }, [allowUndefinedValue, emptyValue, clamp, save]);

    const handleBlur = useCallback(() => {
        if (text === '' && allowUndefinedValue) {
            return;
        }
        const newValue = parse(text);
        if (newValue === undefined) {
            const isEmpty = savedValue.current === undefined || (allowUndefinedValue && savedValue.current === emptyValue);
            setText(isEmpty ? '' : String(savedValue.current));
            return;
        }
        const clampedValue = clamp(newValue);
        if (clampedValue !== newValue) {
            setText(clampedValue.toString());
        }
    }, [allowUndefinedValue, emptyValue, clamp, text]);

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
