// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

// Checks every catalog in i18n/, or in the directory given: each is a JSON
// object, each message parses as ICU MessageFormat and is not empty, and
// en.json entries hold a defaultMessage and a description when they are
// objects. Exits 1 on any problem. config.json and baseline.json are pipeline
// files, not catalogs.
//
//   node scripts/check_i18n.mjs [<dir>]

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {parse} from '@formatjs/icu-messageformat-parser';

const dir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'i18n');
const NOT_CATALOGS = new Set(['config.json', 'baseline.json']);

const problems = [];
const catalogs = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !NOT_CATALOGS.has(f));

for (const file of catalogs) {
    let catalog;
    try {
        catalog = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    } catch (e) {
        problems.push(`${file}: not JSON: ${e.message}`);
        continue;
    }
    if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) {
        problems.push(`${file}: not a JSON object`);
        continue;
    }
    for (const [key, entry] of Object.entries(catalog)) {
        let message = entry;
        if (file === 'en.json' && entry && typeof entry === 'object') {
            if (typeof entry.description !== 'string') {
                problems.push(`${file}: ${key}: description is not a string`);
            }
            message = entry.defaultMessage;
        }
        if (typeof message !== 'string' || message === '') {
            problems.push(`${file}: ${key}: message is empty or not a string`);
            continue;
        }
        try {
            parse(message);
        } catch (e) {
            problems.push(`${file}: ${key}: ${e.message}: ${JSON.stringify(message)}`);
        }
    }
}

for (const problem of problems) {
    console.error(problem);
}
if (problems.length) {
    process.exitCode = 1;
} else {
    console.log(`${catalogs.length} catalogs OK`);
}
