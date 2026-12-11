// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

// formatjs formatter for i18n/en.json, as in the webapp of mattermost/mattermost.
//
// Each entry pairs the defaultMessage with a description: where the string
// appears and what its variables refer to, for translators. A description
// written in source wins, otherwise the one already in en.json is carried
// forward, else it is empty. The merge always reads the canonical catalog,
// never --out-file.
//
// Keys sort case-insensitively, with underscore before dot.

const fs = require('fs');
const path = require('path');

const CATALOG = path.join(__dirname, '..', 'i18n', 'en.json');

function readCatalog(file = CATALOG) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
        if (e.code === 'ENOENT') {
            return {};
        }
        throw e;
    }
}

// msgs as en.json holds them, carrying descriptions forward from existing.
function formatMessages(msgs, existing) {
    return Object.keys(msgs).reduce((all, k) => {
        if (typeof msgs[k].defaultMessage !== 'string') {
            throw new Error(`${k}: defaultMessage is not a string literal, so it cannot be extracted.`);
        }
        const previous = existing[k] && typeof existing[k] === 'object' ? existing[k].description : '';
        all[k] = {
            defaultMessage: msgs[k].defaultMessage,
            description: msgs[k].description || previous || '',
        };
        return all;
    }, {});
}

module.exports.readCatalog = readCatalog;
module.exports.formatMessages = formatMessages;
module.exports.format = (msgs) => formatMessages(msgs, readCatalog());

module.exports.compile = (msgs) => msgs;

module.exports.compareMessages = (el1, el2) => {
    const key1 = el1.key.toLowerCase().replace(/_/g, '\x00');
    const key2 = el2.key.toLowerCase().replace(/_/g, '\x00');
    if (key1 < key2) {
        return -1;
    }
    if (key1 > key2) {
        return 1;
    }
    return 0;
};
