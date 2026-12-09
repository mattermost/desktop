// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import {ApiRequestError, apiLogin, apiRequest} from './client';
import {getTestServerCredentials} from './credentials';

export const CALLS_PLUGIN_ID = 'com.mattermost.calls';

// Mattermost's POST /plugins/{id}/{enable,disable} runs SaveConfig ->
// syncPluginsActiveState -> Activate/Deactivate synchronously inside the HTTP
// handler (plus OnConfigurationChange hooks and cluster config sync), and
// /plugins/marketplace downloads + unpacks the bundle synchronously. Under
// shared CI server load that exceeds the default 30s client timeout.
export const PLUGIN_LIFECYCLE_TIMEOUT_MS = 90_000;

type PluginManifest = {
    id: string;
    version?: string;
};

type PluginList = {
    active: PluginManifest[];
    inactive: PluginManifest[];
};

let cachedCallsPluginVersion: string | undefined;

async function getCallsPluginVersion(baseUrl: string, token: string): Promise<string | undefined> {
    const plugins = await apiRequest<PluginList>(baseUrl, token, '/api/v4/plugins');
    cachedCallsPluginVersion = plugins.active.find((plugin) => plugin.id === CALLS_PLUGIN_ID)?.version || undefined;
    return cachedCallsPluginVersion;
}

/**
 * Calls version for the current Playwright worker. globalSetup's cache does
 * not survive into workers, so this re-reads GET /api/v4/plugins once.
 */
export async function resolveCallsPluginVersion(): Promise<string | undefined> {
    if (cachedCallsPluginVersion) {
        return cachedCallsPluginVersion;
    }
    try {
        const {baseUrl, username, password} = getTestServerCredentials();
        const token = await apiLogin(baseUrl, username, password);
        return await getCallsPluginVersion(baseUrl, token);
    } catch {
        return undefined;
    }
}

type ServerConfig = {
    PluginSettings?: {
        Plugins?: Record<string, Record<string, unknown>>;
        PluginStates?: Record<string, {Enable?: boolean}>;
    };
};

function isTimeoutError(error: unknown): boolean {
    return error instanceof ApiRequestError && (error.status === 408 || error.status === 504);
}

async function getCallsPluginState(baseUrl: string, token: string): Promise<'active' | 'inactive' | 'absent'> {
    const plugins = await apiRequest<PluginList>(baseUrl, token, '/api/v4/plugins');
    if (plugins.active.some((p) => p.id === CALLS_PLUGIN_ID)) {
        return 'active';
    }
    if (plugins.inactive.some((p) => p.id === CALLS_PLUGIN_ID)) {
        return 'inactive';
    }
    return 'absent';
}

async function isCallsPluginConfigEnabled(baseUrl: string, token: string): Promise<boolean | undefined> {
    const config = await apiRequest<ServerConfig>(baseUrl, token, '/api/v4/config');
    return config.PluginSettings?.PluginStates?.[CALLS_PLUGIN_ID]?.Enable;
}

/**
 * Request a Calls plugin state transition (`enable` or `disable`).
 *
 * Mattermost executes plugin activation/deactivation synchronously inside
 * SaveConfig, so an HTTP 408 (client timeout) or 504 (ingress/LB timeout) can
 * occur even after the config write succeeded and the server is finishing the
 * transition. If a timeout occurs and the config does not yet reflect the
 * desired state, retry the request once; otherwise let the caller's polling
 * loop wait for the transition to complete.
 */
export async function postCallsPluginLifecycle(
    baseUrl: string,
    token: string,
    action: 'enable' | 'disable',
): Promise<void> {
    const endpoint = `/api/v4/plugins/${CALLS_PLUGIN_ID}/${action}`;
    const desiredEnabled = action === 'enable';
    try {
        await apiRequest<Record<string, unknown>>(baseUrl, token, endpoint, {
            method: 'POST',
            timeoutMs: PLUGIN_LIFECYCLE_TIMEOUT_MS,
        });
    } catch (error) {
        if (!isTimeoutError(error)) {
            throw error;
        }
        const configEnabled = await isCallsPluginConfigEnabled(baseUrl, token).catch(() => undefined);
        if (configEnabled !== desiredEnabled) {
            try {
                await apiRequest<Record<string, unknown>>(baseUrl, token, endpoint, {
                    method: 'POST',
                    timeoutMs: PLUGIN_LIFECYCLE_TIMEOUT_MS,
                });
            } catch (retryError) {
                if (!isTimeoutError(retryError)) {
                    throw retryError;
                }
            }
        }
    }
}

export async function isCallsPluginEnabled(baseUrl: string, token: string): Promise<boolean> {
    const plugins = await apiRequest<PluginList>(baseUrl, token, '/api/v4/plugins');
    return plugins.active.some((p) => p.id === CALLS_PLUGIN_ID);
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function isCallsTestModeOff(baseUrl: string, token: string): Promise<boolean> {
    const config = await apiRequest<ServerConfig>(baseUrl, token, '/api/v4/config');
    const current = config.PluginSettings?.Plugins?.[CALLS_PLUGIN_ID] ?? {};

    // Both keys must be true — see disableCallsTestMode.
    return current.DefaultEnabled === true && current.defaultenabled === true;
}

async function isCallsSlashCommandRegistered(baseUrl: string, token: string): Promise<boolean> {
    const teams = await apiRequest<Array<{id: string}>>(baseUrl, token, '/api/v4/users/me/teams');
    if (teams.length === 0) {
        throw new Error('Calls setup user belongs to no teams — cannot verify /call is registered');
    }
    const commands = await apiRequest<Array<{trigger: string}>>(
        baseUrl,
        token,
        `/api/v4/commands?team_id=${teams[0].id}`,
    );
    return commands.some((c) => c.trigger === 'call');
}

/**
 * Wait until Calls is usable: plugin active, test mode off, `/call` registered.
 * The plugin can report active before slash commands exist, so "active" alone is not enough.
 */
async function waitForCallsPluginReady(
    baseUrl: string,
    token: string,
    timeoutMs = 60_000,
): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    let lastReason = 'plugin not active';

    while (Date.now() < deadline) {
        if (await isCallsPluginEnabled(baseUrl, token)) {
            if (await isCallsTestModeOff(baseUrl, token)) {
                if (await isCallsSlashCommandRegistered(baseUrl, token)) {
                    return;
                }
                lastReason = '/call slash command not registered';
            } else {
                // Re-apply in case a concurrent /api/v4/config/patch from another shard
                // or plugin activation overwrote DefaultEnabled during read-modify-write.
                lastReason = 'test mode still enabled';
                await disableCallsTestMode(baseUrl, token).catch(() => {});
            }
        } else {
            lastReason = 'plugin not active';
        }
        await sleep(2_000);
    }

    throw new Error(
        `Calls plugin (${CALLS_PLUGIN_ID}) not ready within ${Math.round(timeoutMs / 1000)}s (${lastReason})`,
    );
}

/**
 * Turn Test mode off so non-admin users can start calls.
 *
 * Note: the UI label "Test mode" maps to the config key `DefaultEnabled` (inverted:
 * DefaultEnabled=true means test mode off). Both casings must be written —
 * `DefaultEnabled` for the plugin, `defaultenabled` for the System Console display.
 * The read-then-merge is required because config.Merge replaces the entire plugin
 * settings map, so a one-line patch drops every other Calls setting.
 */
async function disableCallsTestMode(baseUrl: string, token: string): Promise<void> {
    const config = await apiRequest<ServerConfig>(baseUrl, token, '/api/v4/config');
    const current = config.PluginSettings?.Plugins?.[CALLS_PLUGIN_ID] ?? {};

    // Both casing variants are required. The plugin.json schema key is `DefaultEnabled`
    // (PascalCase), which is what the System Console and GET /api/v4/config use. The
    // plugin's Go struct JSON tag is `defaultenabled` (lowercase), which is what
    // LoadPluginConfiguration deserializes into the in-memory config struct. Writing
    // only the PascalCase key leaves the in-memory field at its zero value (false = test
    // mode ON). The System Console writes both on every save — we do the same.
    const settings: Record<string, unknown> = {...current, DefaultEnabled: true, defaultenabled: true};

    // Clear the inert `TestMode` key written by earlier revisions of this helper.
    delete settings.TestMode;

    await apiRequest<Record<string, unknown>>(baseUrl, token, '/api/v4/config/patch', {
        method: 'PUT',
        body: JSON.stringify({
            PluginSettings: {
                Plugins: {
                    [CALLS_PLUGIN_ID]: settings,
                },
            },
        }),
    });
}

/**
 * Ensure the Calls plugin is installed, active, and configured for E2E testing.
 *
 * - Installs the plugin from the marketplace if absent.
 * - Restarts the plugin if it is already running.
 * - Turns Test mode off once the plugin is active.
 */
export async function ensureCallsPlugin(baseUrl: string, token: string): Promise<void> {
    const state = await getCallsPluginState(baseUrl, token);
    switch (state) {
    case 'active': {
        // Restart resets the plugin's in-memory per-user API rate limiter
        // (burst 10, refill 1/sec), giving each spec file a fresh bucket.
        await postCallsPluginLifecycle(baseUrl, token, 'disable');

        const disableDeadline = Date.now() + 30_000;
        while (Date.now() < disableDeadline) {
            if (!await isCallsPluginEnabled(baseUrl, token)) {
                break;
            }
            await sleep(1_000);
        }

        if (await isCallsPluginEnabled(baseUrl, token)) {
            throw new Error(`Calls plugin (${CALLS_PLUGIN_ID}) did not disable within 30s`);
        }

        await postCallsPluginLifecycle(baseUrl, token, 'enable');
        break;
    }
    case 'inactive':
        // Plugin is already installed (e.g., left inactive after a prior interrupted restart).
        await postCallsPluginLifecycle(baseUrl, token, 'enable');
        break;
    case 'absent':
        // Plugin is absent — install it from the marketplace.
        await apiRequest<Record<string, unknown>>(baseUrl, token, '/api/v4/config/patch', {
            method: 'PUT',
            body: JSON.stringify({PluginSettings: {Enable: true}}),
        });

        await apiRequest<Record<string, unknown>>(baseUrl, token, '/api/v4/plugins/marketplace', {
            method: 'POST',
            body: JSON.stringify({id: CALLS_PLUGIN_ID, version: ''}),
            timeoutMs: PLUGIN_LIFECYCLE_TIMEOUT_MS,
        });

        // Marketplace install leaves the plugin inactive — enable it explicitly.
        await postCallsPluginLifecycle(baseUrl, token, 'enable');
        break;
    default: {
        const exhaustive: never = state;
        throw new Error(`Unhandled Calls plugin state: ${exhaustive}`);
    }
    }

    // Wait until the plugin is active before reading or writing its config.
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
        if (await isCallsPluginEnabled(baseUrl, token)) {
            break;
        }
        await sleep(2_000);
    }

    if (!await isCallsPluginEnabled(baseUrl, token)) {
        throw new Error(`Calls plugin (${CALLS_PLUGIN_ID}) did not become active within 60s`);
    }

    await disableCallsTestMode(baseUrl, token);
    await waitForCallsPluginReady(baseUrl, token, 30_000);
    await getCallsPluginVersion(baseUrl, token);
}
