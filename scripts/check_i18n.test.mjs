// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterEach, describe, test} from 'node:test';
import {fileURLToPath} from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check_i18n.mjs');

const dirs = [];
function catalogs(files) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-i18n-'));
    dirs.push(dir);
    for (const [name, body] of Object.entries(files)) {
        fs.writeFileSync(path.join(dir, name), typeof body === 'string' ? body : JSON.stringify(body));
    }
    return dir;
}
const check = (dir) => spawnSync(process.execPath, [script, dir], {encoding: 'utf8'});

const en = {
    'app.join': {defaultMessage: 'Join {channel}', description: 'Button that joins the channel named by {channel}'},
    'app.count': {defaultMessage: '{count, plural, one {# file} other {# files}}', description: 'Number of files downloaded'},
};

describe('check_i18n.mjs', () => {
    afterEach(() => {
        for (const dir of dirs.splice(0)) {
            fs.rmSync(dir, {recursive: true, force: true});
        }
    });

    test('passes catalogs that parse, and skips the pipeline\'s own files', () => {
        const r = check(catalogs({
            'en.json': en,
            'de.json': {'app.join': '{channel} beitreten', 'app.count': '{count, plural, one {# Datei} other {# Dateien}}'},
            'config.json': {surfaces: {}},
            'baseline.json': '{"app": {"de": "abc"}}',
        }));
        assert.equal(r.status, 0, r.stderr);
        assert.match(r.stdout, /^2 catalogs OK/);
    });

    test('rejects a catalog that is not JSON, or not an object', () => {
        const r = check(catalogs({'en.json': en, 'de.json': '{"app.join": ', 'fr.json': '["Rejoindre"]'}));
        assert.equal(r.status, 1);
        assert.match(r.stderr, /^de\.json: not JSON: /m);
        assert.match(r.stderr, /^fr\.json: not a JSON object$/m);
    });

    test('rejects an empty message and one that does not parse as ICU', () => {
        const r = check(catalogs({'en.json': en, 'de.json': {'app.join': '', 'app.count': '{count, plural, one {# Datei}'}}));
        assert.equal(r.status, 1);
        assert.match(r.stderr, /^de\.json: app\.join: message is empty or not a string$/m);
        assert.match(r.stderr, /^de\.json: app\.count: .+: "\{count, plural, one \{# Datei\}"$/m);
    });

    test('requires a defaultMessage and a description of each en.json entry', () => {
        const r = check(catalogs({'en.json': {'app.join': {defaultMessage: 'Join {channel}'}, 'app.leave': {description: 'Button that leaves the channel'}}}));
        assert.equal(r.status, 1);
        assert.match(r.stderr, /^en\.json: app\.join: description is not a string$/m);
        assert.match(r.stderr, /^en\.json: app\.leave: message is empty or not a string$/m);
    });

    test('checks the app\'s own catalogs by default', () => {
        const r = spawnSync(process.execPath, [script], {encoding: 'utf8'});
        assert.equal(r.status, 0, r.stderr);
        assert.match(r.stdout, /catalogs OK/);
    });
});
