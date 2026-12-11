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

    function readExecLine(desktopFilePath) {
        const desktopContent = fs.readFileSync(desktopFilePath, 'utf8');
        return desktopContent.split('\n').find((line) => line.startsWith('Exec='));
    }

    it('quotes the executable path in Exec while keeping %U unquoted', () => {
        const dir = createTempWorkspace('standard-path');
        const scriptCopy = path.join(dir, 'create_desktop_file.sh');

        execFileSync('sh', [scriptCopy], {cwd: dir});

        expect(readExecLine(path.join(dir, 'com.Mattermost.Desktop.desktop'))).toBe(
            `Exec="${dir}/com.Mattermost.Desktop" %U`,
        );
    });

    it('preserves spaces inside the quoted executable path in Exec', () => {
        const dir = createTempWorkspace('Mattermost Desktop Test');
        const scriptCopy = path.join(dir, 'create_desktop_file.sh');

        execFileSync('sh', [scriptCopy], {cwd: dir});

        expect(readExecLine(path.join(dir, 'com.Mattermost.Desktop.desktop'))).toBe(
            `Exec="${dir}/com.Mattermost.Desktop" %U`,
        );
    });

    it('escapes double quotes inside the executable path in Exec', () => {
        const dir = createTempWorkspace('dir"quote');
        const scriptCopy = path.join(dir, 'create_desktop_file.sh');

        execFileSync('sh', [scriptCopy], {cwd: dir});

        const expectedPath = dir.replace(/"/g, '\\"');
        expect(readExecLine(path.join(dir, 'com.Mattermost.Desktop.desktop'))).toBe(
            `Exec="${expectedPath}/com.Mattermost.Desktop" %U`,
        );
    });

    it.each(['dir\\bs', 'dir\\\\bs'])('escapes single and consecutive backslashes in %s', (folderName) => {
        const dir = createTempWorkspace(folderName);
        const scriptCopy = path.join(dir, 'create_desktop_file.sh');

        execFileSync('sh', [scriptCopy], {cwd: dir});

        const expectedPath = dir.replace(/\\/g, '\\\\\\\\');
        expect(readExecLine(path.join(dir, 'com.Mattermost.Desktop.desktop'))).toBe(
            `Exec="${expectedPath}/com.Mattermost.Desktop" %U`,
        );
    });

    it('escapes both backslashes and double quotes without breaking either', () => {
        const dir = createTempWorkspace('dir\\and"both');
        const scriptCopy = path.join(dir, 'create_desktop_file.sh');

        execFileSync('sh', [scriptCopy], {cwd: dir});

        const expectedPath = dir.replace(/\\/g, '\\\\\\\\').replace(/"/g, '\\"');
        expect(readExecLine(path.join(dir, 'com.Mattermost.Desktop.desktop'))).toBe(
            `Exec="${expectedPath}/com.Mattermost.Desktop" %U`,
        );
    });

    it.each(['dir$var', 'dir`cmd`'])('escapes $ and backticks in Exec per XDG spec for %s', (folderName) => {
        const dir = createTempWorkspace(folderName);
        const scriptCopy = path.join(dir, 'create_desktop_file.sh');

        execFileSync('sh', [scriptCopy], {cwd: dir});

        const expectedPath = dir.replace(/\\/g, '\\\\\\\\').replace(/"/g, '\\"').replace(/[$`]/g, '\\$&');
        expect(readExecLine(path.join(dir, 'com.Mattermost.Desktop.desktop'))).toBe(
            `Exec="${expectedPath}/com.Mattermost.Desktop" %U`,
        );
    });

    it('writes the desktop file to the current working directory while pointing Exec to the script directory', () => {
        const scriptDir = createTempWorkspace('app-install-dir');
        const scriptCopy = path.join(scriptDir, 'create_desktop_file.sh');
        const callerDir = createTempWorkspace('caller working dir');

        execFileSync('sh', [scriptCopy], {cwd: callerDir});

        expect(fs.existsSync(path.join(callerDir, 'com.Mattermost.Desktop.desktop'))).toBe(true);
        expect(fs.existsSync(path.join(scriptDir, 'com.Mattermost.Desktop.desktop'))).toBe(false);
        expect(readExecLine(path.join(callerDir, 'com.Mattermost.Desktop.desktop'))).toBe(
            `Exec="${scriptDir}/com.Mattermost.Desktop" %U`,
        );
    });

    it('resolves symlinked script paths to the real install directory in Exec', () => {
        const realDir = createTempWorkspace('real-install-dir');
        const scriptCopy = path.join(realDir, 'create_desktop_file.sh');

        const linkParent = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-desktop-link-'));
        tempDirs.push(linkParent);
        const symlinkDir = path.join(linkParent, 'symlink-install-dir');
        fs.symlinkSync(realDir, symlinkDir, 'dir');

        const symlinkScript = path.join(symlinkDir, 'create_desktop_file.sh');
        execFileSync('sh', [symlinkScript], {cwd: realDir});

        expect(readExecLine(path.join(realDir, 'com.Mattermost.Desktop.desktop'))).toBe(
            `Exec="${realDir}/com.Mattermost.Desktop" %U`,
        );
    });
});