// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {execFileSync} from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const describeLinux = process.platform === 'linux' ? describe : describe.skip;

describeLinux('src/assets/linux/create_desktop_file.sh', () => {
    const sourceScript = path.resolve(__dirname, 'create_desktop_file.sh');
    let tempDirs;

    beforeEach(() => {
        tempDirs = [];
    });

    afterEach(() => {
        for (const dir of tempDirs) {
            fs.rmSync(dir, {recursive: true, force: true});
        }
    });

    function createTempWorkspace(folderName) {
        const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-desktop-entry-'));
        tempDirs.push(baseDir);
        const targetDir = folderName ? path.join(baseDir, folderName) : baseDir;
        fs.mkdirSync(targetDir, {recursive: true});
        const scriptCopy = path.join(targetDir, 'create_desktop_file.sh');
        fs.copyFileSync(sourceScript, scriptCopy);
        return fs.realpathSync(targetDir);
    }

    it('quotes the executable path in Exec while keeping %U unquoted', () => {
        const dir = createTempWorkspace('standard-path');
        const scriptCopy = path.join(dir, 'create_desktop_file.sh');

        execFileSync('sh', [scriptCopy], {cwd: dir});

        const desktopContent = fs.readFileSync(path.join(dir, 'com.Mattermost.Desktop.desktop'), 'utf8');
        const execLine = desktopContent.split('\n').find((line) => line.startsWith('Exec='));
        expect(execLine).toBe(`Exec="${dir}/com.Mattermost.Desktop" %U`);
    });

    it('preserves spaces inside the quoted executable path in Exec', () => {
        const dir = createTempWorkspace('Mattermost Desktop Test');
        const scriptCopy = path.join(dir, 'create_desktop_file.sh');

        execFileSync('sh', [scriptCopy], {cwd: dir});

        const desktopContent = fs.readFileSync(path.join(dir, 'com.Mattermost.Desktop.desktop'), 'utf8');
        const execLine = desktopContent.split('\n').find((line) => line.startsWith('Exec='));
        expect(execLine).toBe(`Exec="${dir}/com.Mattermost.Desktop" %U`);
    });
});
