// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

// CI util unit tests: run with `node --test e2e/helpers/*.test.js`.

const {describe, it} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ts = require('typescript');

const e2eRoot = path.join(__dirname, '..');
const userSrc = fs.readFileSync(path.join(e2eRoot, 'helpers/server_api/user.ts'), 'utf8');
const channelSrc = fs.readFileSync(path.join(e2eRoot, 'helpers/server_api/channel.ts'), 'utf8');
const pluginSrc = fs.readFileSync(path.join(e2eRoot, 'helpers/server_api/plugin.ts'), 'utf8');
const globalSetupSrc = fs.readFileSync(path.join(e2eRoot, 'global-setup.ts'), 'utf8');

function loadTsModule(filePath, mocks = {}) {
    const source = fs.readFileSync(filePath, 'utf8');
    const {outputText} = ts.transpileModule(source, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2020,
            esModuleInterop: true,
        },
        fileName: filePath,
    });
    const mod = {exports: {}};
    const wrapper = vm.runInThisContext(
        `(function(exports, require, module, __filename, __dirname) {\n${outputText}\n})`,
        {filename: filePath},
    );
    const localRequire = (specifier) => {
        if (Object.prototype.hasOwnProperty.call(mocks, specifier)) {
            return mocks[specifier];
        }
        return require(specifier);
    };
    wrapper(mod.exports, localRequire, mod, filePath, path.dirname(filePath));
    return mod.exports;
}

const clientMod = loadTsModule(path.join(e2eRoot, 'helpers/server_api/client.ts'));
const pluginMod = loadTsModule(path.join(e2eRoot, 'helpers/server_api/plugin.ts'), {
    './client': clientMod,
    './credentials': {
        getTestServerCredentials: () => {
            throw new Error('getTestServerCredentials should not be called in unit tests');
        },
    },
});

function jsonResponse(body, status = 200) {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return {
        ok: status >= 200 && status < 300,
        status,
        headers: new Headers({'Content-Type': 'application/json'}),
        json: async () => JSON.parse(text),
        text: async () => text,
    };
}

async function withMockFetch(handler, fn) {
    const origFetch = global.fetch;
    const origSetTimeout = global.setTimeout;
    const calls = [];
    let lastTimeoutMs;

    global.setTimeout = (callback, delay, ...args) => {
        lastTimeoutMs = delay;
        return origSetTimeout(callback, delay, ...args);
    };
    global.fetch = async (url, init = {}) => {
        const parsed = new URL(url);
        const call = {
            method: init.method ?? 'GET',
            path: `${parsed.pathname}${parsed.search}`,
            body: init.body ? JSON.parse(init.body) : undefined,
            timeoutMs: lastTimeoutMs,
            signal: init.signal,
        };
        calls.push(call);
        return handler(call, calls);
    };

    try {
        return await fn(calls);
    } finally {
        global.fetch = origFetch;
        global.setTimeout = origSetTimeout;
    }
}

describe('user.ts leftover sweep uses the 60-minute age filter', () => {
    it('archives only isStaleLeftoverCallsE2EChannel hits', () => {
        assert.match(userSrc, /import \{isStaleLeftoverCallsE2EChannel\} from '\.\.\/leftoverCallsChannel'/);
        assert.match(userSrc, /if \(isStaleLeftoverCallsE2EChannel\(channel\)\)/);
    });
});

describe('concurrent leftover archive', () => {
    it('apiArchiveChannel treats already-archived 400/404 as success', () => {
        assert.match(channelSrc, /status === 400 \|\| status === 404/);
        assert.match(channelSrc, /isAlreadyArchivedChannelStatus\(error\.status\)/);
    });
});

describe('globalSetup leftover sweep + shard-1 Calls restart', () => {
    it('sweeps leftovers on every shard, then restarts Calls only on shard 1', () => {
        assert.match(globalSetupSrc, /archiveLeftoverCallsE2EChannels\(serverUrl, token\)/);
        assert.match(globalSetupSrc, /if \(restartPlugin\) \{/);
        assert.match(globalSetupSrc, /await ensureCallsPlugin\(serverUrl, token\);/);
        assert.doesNotMatch(globalSetupSrc, /await waitForCallsPluginReady/);
        assert.match(globalSetupSrc, /const restartCallsPlugin = !config\.shard \|\| config\.shard\.current === 1;/);

        const sweepIdx = globalSetupSrc.indexOf('archiveLeftoverCallsE2EChannels(serverUrl, token)');
        const restartIdx = globalSetupSrc.indexOf('if (restartPlugin) {');
        assert.ok(sweepIdx > 0 && restartIdx > sweepIdx, 'sweep must run before shard-1 plugin restart');
        assert.equal(globalSetupSrc.includes('if (restartPlugin) {\n        const archived'), false);
    });

    it('guards SiteURL config patch and re-applies Calls test mode disable on concurrent write races', () => {
        assert.match(globalSetupSrc, /currentConfig\.ServiceSettings\?\.SiteURL !== serverUrl/);
        assert.match(pluginSrc, /lastReason = 'test mode still enabled';\s+await disableCallsTestMode\(baseUrl, token\)/);
    });
});

describe('Calls plugin lifecycle timeout and retry handling', () => {
    const BASE_URL = 'https://mm.example.test';
    const TOKEN = 'test-token';
    const CALLS_ID = pluginMod.CALLS_PLUGIN_ID;

    it('apiRequest aborts after custom timeoutMs and throws a 408 ApiRequestError', async () => {
        await withMockFetch((call) => new Promise((_resolve, reject) => {
            call.signal.addEventListener('abort', () => {
                reject(new DOMException('The operation was aborted.', 'AbortError'));
            }, {once: true});
        }), async () => {
            await assert.rejects(
                () => clientMod.apiRequest(BASE_URL, TOKEN, `/api/v4/plugins/${CALLS_ID}/enable`, {
                    method: 'POST',
                    timeoutMs: 25,
                }),
                (error) => {
                    assert.ok(error instanceof clientMod.ApiRequestError);
                    assert.equal(error.status, 408);
                    assert.match(error.message, /timed out after 25ms/);
                    return true;
                },
            );
        });
    });

    it('postCallsPluginLifecycle uses the 90s timeout on the first POST and does not retry on 200', async () => {
        await withMockFetch(() => jsonResponse({status: 'OK'}), async (calls) => {
            await pluginMod.postCallsPluginLifecycle(BASE_URL, TOKEN, 'enable');
            assert.equal(calls.length, 1);
            assert.equal(calls[0].method, 'POST');
            assert.equal(calls[0].path, `/api/v4/plugins/${CALLS_ID}/enable`);
            assert.equal(calls[0].timeoutMs, 90_000);
        });
    });

    it('postCallsPluginLifecycle skips retry after 408 or 504 when server config already reflects desired state', async () => {
        for (const [status, action, expectedEnable] of [[408, 'enable', true], [504, 'disable', false]]) {
            await withMockFetch((call) => {
                if (call.method === 'POST') {
                    return jsonResponse('timeout', status);
                }
                if (call.method === 'GET' && call.path === '/api/v4/config') {
                    return jsonResponse({PluginSettings: {PluginStates: {[CALLS_ID]: {Enable: expectedEnable}}}});
                }
                throw new Error(`Unexpected request: ${call.method} ${call.path}`);
            }, async (calls) => {
                await pluginMod.postCallsPluginLifecycle(BASE_URL, TOKEN, action);
                assert.deepEqual(
                    calls.map((c) => `${c.method} ${c.path}`),
                    [`POST /api/v4/plugins/${CALLS_ID}/${action}`, 'GET /api/v4/config'],
                );
                assert.equal(calls[0].timeoutMs, 90_000);
            });
        }
    });

    it('postCallsPluginLifecycle retries once with 90s timeout when config has not transitioned and tolerates a second 408/504', async () => {
        for (const [firstStatus, retryStatus] of [[408, 200], [504, 504], [408, 408]]) {
            let postCount = 0;
            await withMockFetch((call) => {
                if (call.method === 'POST') {
                    postCount += 1;
                    const status = postCount === 1 ? firstStatus : retryStatus;
                    return jsonResponse(status === 200 ? {status: 'OK'} : 'timeout', status);
                }
                if (call.method === 'GET' && call.path === '/api/v4/config') {
                    return jsonResponse({PluginSettings: {PluginStates: {[CALLS_ID]: {Enable: false}}}});
                }
                throw new Error(`Unexpected request: ${call.method} ${call.path}`);
            }, async (calls) => {
                await pluginMod.postCallsPluginLifecycle(BASE_URL, TOKEN, 'enable');
                assert.deepEqual(
                    calls.map((c) => `${c.method} ${c.path}`),
                    [
                        `POST /api/v4/plugins/${CALLS_ID}/enable`,
                        'GET /api/v4/config',
                        `POST /api/v4/plugins/${CALLS_ID}/enable`,
                    ],
                );
                assert.equal(calls[0].timeoutMs, 90_000);
                assert.equal(calls[2].timeoutMs, 90_000);
            });
        }
    });

    it('postCallsPluginLifecycle rethrows non-timeout errors on initial and retry POSTs', async () => {
        await withMockFetch(() => jsonResponse('server error', 500), async (calls) => {
            await assert.rejects(
                () => pluginMod.postCallsPluginLifecycle(BASE_URL, TOKEN, 'enable'),
                (error) => error instanceof clientMod.ApiRequestError && error.status === 500,
            );
            assert.equal(calls.length, 1);
        });

        let postCount = 0;
        await withMockFetch((call) => {
            if (call.method === 'POST') {
                postCount += 1;
                return postCount === 1 ? jsonResponse('gateway timeout', 504) : jsonResponse('boom', 500);
            }
            if (call.method === 'GET' && call.path === '/api/v4/config') {
                return jsonResponse({PluginSettings: {PluginStates: {[CALLS_ID]: {Enable: false}}}});
            }
            throw new Error(`Unexpected request: ${call.method} ${call.path}`);
        }, async (calls) => {
            await assert.rejects(
                () => pluginMod.postCallsPluginLifecycle(BASE_URL, TOKEN, 'enable'),
                (error) => error instanceof clientMod.ApiRequestError && error.status === 500,
            );
            assert.equal(calls.length, 3);
        });
    });

    it('ensureCallsPlugin enables an inactive plugin with 90s timeout without disabling or reinstalling', async () => {
        let enabled = false;
        let pluginConfig = {};

        await withMockFetch((call) => {
            if (call.method === 'GET' && call.path === '/api/v4/plugins') {
                const entry = {id: CALLS_ID, version: '1.12.0'};
                return jsonResponse(enabled ? {active: [entry], inactive: []} : {active: [], inactive: [entry]});
            }
            if (call.method === 'POST' && call.path === `/api/v4/plugins/${CALLS_ID}/enable`) {
                enabled = true;
                return jsonResponse({status: 'OK'});
            }
            if (call.method === 'GET' && call.path === '/api/v4/config') {
                return jsonResponse({PluginSettings: {Plugins: {[CALLS_ID]: pluginConfig}}});
            }
            if (call.method === 'PUT' && call.path === '/api/v4/config/patch') {
                pluginConfig = call.body.PluginSettings.Plugins[CALLS_ID];
                return jsonResponse({PluginSettings: {Plugins: {[CALLS_ID]: pluginConfig}}});
            }
            if (call.method === 'GET' && call.path === '/api/v4/users/me/teams') {
                return jsonResponse([{id: 'team-1'}]);
            }
            if (call.method === 'GET' && call.path === '/api/v4/commands?team_id=team-1') {
                return jsonResponse([{trigger: 'call'}]);
            }
            throw new Error(`Unexpected request: ${call.method} ${call.path}`);
        }, async (calls) => {
            await pluginMod.ensureCallsPlugin(BASE_URL, TOKEN);
            const enableCall = calls.find((c) => c.method === 'POST' && c.path === `/api/v4/plugins/${CALLS_ID}/enable`);
            assert.ok(enableCall, 'expected enable POST');
            assert.equal(enableCall.timeoutMs, 90_000);
            assert.equal(calls.some((c) => c.path.endsWith('/disable') || c.path === '/api/v4/plugins/marketplace'), false);
            assert.equal(pluginConfig.DefaultEnabled, true);
            assert.equal(pluginConfig.defaultenabled, true);
        });
    });

    it('ensureCallsPlugin installs an absent plugin via marketplace with 90s timeout and enables it', async () => {
        let state = 'absent';
        let pluginConfig = {};

        await withMockFetch((call) => {
            if (call.method === 'GET' && call.path === '/api/v4/plugins') {
                const entry = {id: CALLS_ID, version: '1.12.0'};
                if (state === 'absent') {
                    return jsonResponse({active: [], inactive: []});
                }
                return jsonResponse(state === 'active' ? {active: [entry], inactive: []} : {active: [], inactive: [entry]});
            }
            if (call.method === 'PUT' && call.path === '/api/v4/config/patch') {
                if (call.body.PluginSettings?.Plugins?.[CALLS_ID]) {
                    pluginConfig = call.body.PluginSettings.Plugins[CALLS_ID];
                }
                return jsonResponse({});
            }
            if (call.method === 'POST' && call.path === '/api/v4/plugins/marketplace') {
                state = 'inactive';
                return jsonResponse({status: 'OK'});
            }
            if (call.method === 'POST' && call.path === `/api/v4/plugins/${CALLS_ID}/enable`) {
                state = 'active';
                return jsonResponse({status: 'OK'});
            }
            if (call.method === 'GET' && call.path === '/api/v4/config') {
                return jsonResponse({PluginSettings: {Plugins: {[CALLS_ID]: pluginConfig}}});
            }
            if (call.method === 'GET' && call.path === '/api/v4/users/me/teams') {
                return jsonResponse([{id: 'team-1'}]);
            }
            if (call.method === 'GET' && call.path === '/api/v4/commands?team_id=team-1') {
                return jsonResponse([{trigger: 'call'}]);
            }
            throw new Error(`Unexpected request: ${call.method} ${call.path}`);
        }, async (calls) => {
            await pluginMod.ensureCallsPlugin(BASE_URL, TOKEN);
            const marketplaceCall = calls.find((c) => c.method === 'POST' && c.path === '/api/v4/plugins/marketplace');
            const enableCall = calls.find((c) => c.method === 'POST' && c.path === `/api/v4/plugins/${CALLS_ID}/enable`);
            assert.ok(marketplaceCall, 'expected marketplace install POST');
            assert.equal(marketplaceCall.timeoutMs, 90_000);
            assert.ok(enableCall, 'expected enable POST');
            assert.equal(enableCall.timeoutMs, 90_000);
        });
    });

    it('ensureCallsPlugin restarts an active plugin even when disable returns 504 after flipping config', async () => {
        let active = true;
        let pluginConfig = {};

        await withMockFetch((call) => {
            if (call.method === 'GET' && call.path === '/api/v4/plugins') {
                const entry = {id: CALLS_ID, version: '1.12.0'};
                return jsonResponse(active ? {active: [entry], inactive: []} : {active: [], inactive: [entry]});
            }
            if (call.method === 'POST' && call.path === `/api/v4/plugins/${CALLS_ID}/disable`) {
                active = false;
                return jsonResponse('gateway timeout', 504);
            }
            if (call.method === 'POST' && call.path === `/api/v4/plugins/${CALLS_ID}/enable`) {
                active = true;
                return jsonResponse({status: 'OK'});
            }
            if (call.method === 'GET' && call.path === '/api/v4/config') {
                return jsonResponse({
                    PluginSettings: {
                        PluginStates: {[CALLS_ID]: {Enable: active}},
                        Plugins: {[CALLS_ID]: pluginConfig},
                    },
                });
            }
            if (call.method === 'PUT' && call.path === '/api/v4/config/patch') {
                pluginConfig = call.body.PluginSettings.Plugins[CALLS_ID];
                return jsonResponse({});
            }
            if (call.method === 'GET' && call.path === '/api/v4/users/me/teams') {
                return jsonResponse([{id: 'team-1'}]);
            }
            if (call.method === 'GET' && call.path === '/api/v4/commands?team_id=team-1') {
                return jsonResponse([{trigger: 'call'}]);
            }
            throw new Error(`Unexpected request: ${call.method} ${call.path}`);
        }, async (calls) => {
            await pluginMod.ensureCallsPlugin(BASE_URL, TOKEN);
            const disableCalls = calls.filter((c) => c.method === 'POST' && c.path === `/api/v4/plugins/${CALLS_ID}/disable`);
            const enableCalls = calls.filter((c) => c.method === 'POST' && c.path === `/api/v4/plugins/${CALLS_ID}/enable`);
            assert.equal(disableCalls.length, 1);
            assert.equal(disableCalls[0].timeoutMs, 90_000);
            assert.equal(enableCalls.length, 1);
            assert.equal(enableCalls[0].timeoutMs, 90_000);
        });
    });
});
