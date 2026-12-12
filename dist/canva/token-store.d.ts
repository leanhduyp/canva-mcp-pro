import { CanvaTokenRecord } from "./types.js";
export interface TokenStore {
    load(): Promise<CanvaTokenRecord | null>;
    save(record: CanvaTokenRecord): Promise<void>;
    clear(): Promise<void>;
}
/**
 * In-memory token store (useful for ephemeral sessions and tests).
 */
export declare class MemoryTokenStore implements TokenStore {
    private current;
    constructor(initial?: CanvaTokenRecord | null);
    load(): Promise<CanvaTokenRecord | null>;
    save(record: CanvaTokenRecord): Promise<void>;
    clear(): Promise<void>;
}
/**
 * AES-256-GCM encrypted local token store with 0600 file permissions and atomic swap.
 * Never logs or exposes plaintext tokens in repository directories.
 */
export declare class EncryptedFileTokenStore implements TokenStore {
    private readonly filePath;
    private readonly keyPath;
    private readonly explicitSecret?;
    constructor(options?: {
        storePath?: string;
        encryptionSecret?: string;
    });
    private getMasterKey;
    load(): Promise<CanvaTokenRecord | null>;
    save(record: CanvaTokenRecord): Promise<void>;
    clear(): Promise<void>;
}
