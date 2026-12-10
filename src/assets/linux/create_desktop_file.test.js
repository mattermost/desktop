import {execFileSync} from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

describe('src/assets/linux/create_desktop_file.sh', () => {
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
        return targetDir;
    }

    it('formats Exec without quotes for paths without spaces', () => {
        const dir = createTempWorkspace('standard-path');
        const scriptCopy = path.join(dir, 'create_desktop_file.sh');

        execFileSync('sh', [scriptCopy], {cwd: dir});

        const desktopContent = fs.readFileSync(path.join(dir, 'com.Mattermost.Desktop.desktop'), 'utf8');
        const execLine = desktopContent.split('\n').find((line) => line.startsWith('Exec='));
        expect(execLine).toBe(`Exec=${dir}/com.Mattermost.Desktop %U`);
    });

    it('escapes spaces in Exec for paths containing spaces', () => {
        const dir = createTempWorkspace('Mattermost Desktop Test');
        const scriptCopy = path.join(dir, 'create_desktop_file.sh');

        execFileSync('sh', [scriptCopy], {cwd: dir});

        const desktopContent = fs.readFileSync(path.join(dir, 'com.Mattermost.Desktop.desktop'), 'utf8');
        const execLine = desktopContent.split('\n').find((line) => line.startsWith('Exec='));
        const expectedExecPath = dir.replace(/ /g, '\\ ');
        expect(execLine).toBe(`Exec=${expectedExecPath}/com.Mattermost.Desktop %U`);
    });
});
