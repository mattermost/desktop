// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import {describe, test} from 'node:test';

const {compareMessages, formatMessages, readCatalog} = createRequire(import.meta.url)('./i18n_formatter.js');

describe('i18n_formatter.js', () => {
    test('prefers the description written in source, then the one en.json already holds', () => {
        const existing = {
            'app.carried': {defaultMessage: 'Old', description: 'Written in en.json earlier'},
            'app.replaced': {defaultMessage: 'Save', description: 'Outdated description'},
            'app.flat': 'Close',
        };
        const out = formatMessages({
            'app.carried': {defaultMessage: 'New'},
            'app.replaced': {defaultMessage: 'Save', description: 'Button that saves the form'},
            'app.flat': {defaultMessage: 'Close'},
            'app.new': {defaultMessage: 'Open'},
        }, existing);
        assert.deepEqual(out, {
            'app.carried': {defaultMessage: 'New', description: 'Written in en.json earlier'},
            'app.replaced': {defaultMessage: 'Save', description: 'Button that saves the form'},
            'app.flat': {defaultMessage: 'Close', description: ''},
            'app.new': {defaultMessage: 'Open', description: ''},
        });
    });

    test('rejects a message whose defaultMessage is not a string literal', () => {
        assert.throws(() => formatMessages({'app.dynamic': {description: 'Built at runtime'}}, {}), /^Error: app\.dynamic: defaultMessage is not a string literal/);
    });

    test('reads an absent catalog as empty, and fails on one that is not JSON', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-formatter-'));
        try {
            assert.deepEqual(readCatalog(path.join(dir, 'en.json')), {});
            fs.writeFileSync(path.join(dir, 'en.json'), '{');
            assert.throws(() => readCatalog(path.join(dir, 'en.json')), SyntaxError);
        } finally {
            fs.rmSync(dir, {recursive: true, force: true});
        }
    });

    test('sorts keys case-insensitively, with underscore before dot', () => {
        const keys = ['app.b', 'App.a', 'app_z', 'app.A_b', 'app.a.c'];
        const sorted = keys.map((key) => ({key})).sort(compareMessages).map(({key}) => key);
        assert.deepEqual(sorted, ['app_z', 'App.a', 'app.A_b', 'app.a.c', 'app.b']);
    });
});
