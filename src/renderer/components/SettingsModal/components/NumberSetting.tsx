// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import classNames from 'classnames';
import React, {useState, useCallback} from 'react';

import Input, {SIZE} from 'renderer/components/Input';

import './NumberSetting.scss';

type Props = {
    id: string;
    label: React.ReactNode;
    value?: number | null;
    onSave: (key: string, value: number | null) => void;
    subLabel?: React.ReactNode;
    min?: number;
    max?: number;
    step?: number;
    bottomBorder?: boolean;
    defaultValue?: number | null;
    allowUndefinedValue?: boolean;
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
}: Props) {
    const [value, setValue] = useState<number | undefined>((allowUndefinedValue ? propValue : propValue ?? defaultValue) ?? undefined);

    const handleChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        // Saved as null rather than undefined so the blank value survives JSON serialization of the config
        if (allowUndefinedValue && event.target.value === '') {
            setValue(undefined);
            onSave(id, null);
            return;
        }
        const newValue = parseInt(event.target.value, 10);
        if (!isNaN(newValue)) {
            if (min !== undefined && newValue < min) {
                setValue(min);
                onSave(id, min);
            } else if (max !== undefined && newValue > max) {
                setValue(max);
                onSave(id, max);
            } else {
                setValue(newValue);
                onSave(id, newValue);
            }
        }
    }, [allowUndefinedValue, id, min, max, onSave]);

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
                value={value}
                onChange={handleChange}
                min={min}
                max={max}
                step={step}
                inputSize={SIZE.MEDIUM}
            />
        </div>
    );
}
