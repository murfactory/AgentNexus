import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";

/**
 * Symmetric encryption for secrets stored in DB (PATs, API keys, etc).
 *
 * Uses AES-256-GCM with a key derived from AUTH_SECRET via SHA-256.
 * Format of encrypted output: "enc:v1:<iv>:<authTag>:<ciphertext>"
 * All parts are base64-encoded.
 *
 * Why GCM: authenticated encryption — detects tampering.
 * Why prefix "enc:v1:": allows schema migration later + lets us detect
 *   plaintext values from before encryption was introduced.
 */

const ENC_PREFIX = "enc:v1:";

function getKey(): Buffer {
    const secret = process.env.AUTH_SECRET;
    if (!secret) {
        throw new Error("AUTH_SECRET env var required for secret encryption");
    }
    return createHash("sha256").update(secret, "utf-8").digest();
}

/**
 * Encrypts a plaintext string. Returns the encrypted envelope.
 * If the input is already encrypted (starts with enc:v1:), returns it as-is.
 * If the input is empty/null, returns empty string.
 */
export function encryptSecret(plaintext: string | null | undefined): string {
    if (!plaintext) return "";
    if (plaintext.startsWith(ENC_PREFIX)) return plaintext; // already encrypted

    const key = getKey();
    const iv = randomBytes(12); // GCM recommended IV size
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, "utf-8"), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return `${ENC_PREFIX}${iv.toString("base64")}:${authTag.toString("base64")}:${ciphertext.toString("base64")}`;
}

/**
 * Decrypts an encrypted envelope. If the input doesn't have the enc: prefix,
 * returns it as-is (backwards compatible with plaintext).
 * Returns empty string for empty/null input.
 */
export function decryptSecret(envelope: string | null | undefined): string {
    if (!envelope) return "";
    if (!envelope.startsWith(ENC_PREFIX)) return envelope; // plaintext (legacy)

    const parts = envelope.substring(ENC_PREFIX.length).split(":");
    if (parts.length !== 3) throw new Error("Invalid encrypted envelope");

    const [ivB64, authTagB64, ciphertextB64] = parts;
    const key = getKey();
    const iv = Buffer.from(ivB64, "base64");
    const authTag = Buffer.from(authTagB64, "base64");
    const ciphertext = Buffer.from(ciphertextB64, "base64");

    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plaintext.toString("utf-8");
}

/**
 * Masks a secret for display. Shows first 4 and last 4 chars if long enough.
 */
export function maskSecret(secret: string | null | undefined): string {
    if (!secret) return "";
    const decrypted = secret.startsWith(ENC_PREFIX) ? "***encrypted***" : secret;
    if (decrypted.length <= 8) return "***";
    return `${decrypted.substring(0, 4)}...${decrypted.substring(decrypted.length - 4)}`;
}

/**
 * True if the value is an encrypted envelope (not plaintext).
 */
export function isEncrypted(value: string | null | undefined): boolean {
    return !!value && value.startsWith(ENC_PREFIX);
}
