// =============================================
// Azure Key Vault — Secret Helper (cached)
// =============================================
// Singleton SecretClient + 5min TTL cache. Used by MCP-Bridge and any other
// place that needs to resolve a secret reference like
// `kv-rsm-solution-nexus/<secret-name>` to the actual secret value.
//
// Auth: DefaultAzureCredential — uses App-Service Managed Identity in prod,
// `az login` user locally.
// =============================================

import { DefaultAzureCredential } from '@azure/identity';
import { SecretClient } from '@azure/keyvault-secrets';

const VAULT_URL =
    process.env.AZURE_KEY_VAULT_URL ?? 'https://kv-rsm-solution-nexus.vault.azure.net/';
const TTL_MS = 5 * 60 * 1000;

interface CacheEntry {
    value: string;
    expiresAt: number;
}
const cache = new Map<string, CacheEntry>();

let _client: SecretClient | null = null;
function client(): SecretClient {
    if (!_client) {
        _client = new SecretClient(VAULT_URL, new DefaultAzureCredential());
    }
    return _client;
}

/**
 * Fetch a secret from the configured Key Vault by its bare name (no
 * `kv-…/` prefix). Cached for 5 minutes per process.
 */
export async function getKeyVaultSecret(name: string): Promise<string> {
    const now = Date.now();
    const hit = cache.get(name);
    if (hit && hit.expiresAt > now) return hit.value;

    const secret = await client().getSecret(name);
    const value = secret.value ?? '';
    cache.set(name, { value, expiresAt: now + TTL_MS });
    return value;
}

/**
 * Resolve a secret reference of the form `<vault-name>/<secret-name>`
 * (e.g. `kv-rsm-solution-nexus/github-mcp-token`) to the secret's value.
 *
 * The vault-name segment must match the configured `AZURE_KEY_VAULT_URL`
 * host, otherwise an error is thrown. This guards against a misconfigured
 * connection accidentally pulling secrets from the wrong vault.
 */
export async function resolveSecretRef(ref: string): Promise<string> {
    const trimmed = ref.trim();
    if (!trimmed) {
        throw new Error('Secret reference is empty.');
    }

    const parts = trimmed.split('/').filter(Boolean);
    if (parts.length < 2) {
        throw new Error(
            `Invalid secret reference "${ref}". Expected "<vault-name>/<secret-name>".`,
        );
    }

    const vaultName = parts[0];
    const secretName = parts[parts.length - 1];

    // VAULT_URL host looks like "kv-rsm-solution-nexus.vault.azure.net".
    // The first DNS label is the vault-name we expect to see in the ref.
    let configuredVaultName: string;
    try {
        const url = new URL(VAULT_URL);
        configuredVaultName = url.hostname.split('.')[0];
    } catch {
        throw new Error(`AZURE_KEY_VAULT_URL is not a valid URL: ${VAULT_URL}`);
    }

    if (vaultName !== configuredVaultName) {
        throw new Error(
            `Secret reference "${ref}" points at vault "${vaultName}" ` +
                `but app is configured for "${configuredVaultName}". Refusing to fetch.`,
        );
    }

    return getKeyVaultSecret(secretName);
}

/** Clears the in-memory secret cache. Used by admin tooling / tests. */
export function clearKeyVaultCache(): void {
    cache.clear();
}
