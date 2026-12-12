import crypto from "crypto";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { CanvaTokenRecord } from "./types.js";

const DEFAULT_STORE_DIR = path.join(os.homedir(), ".canva-mcp-pro");

export interface TokenStore {
  load(): Promise<CanvaTokenRecord | null>;
  save(record: CanvaTokenRecord): Promise<void>;
  clear(): Promise<void>;
}

/**
 * In-memory token store (useful for ephemeral sessions and tests).
 */
export class MemoryTokenStore implements TokenStore {
  private current: CanvaTokenRecord | null;

  constructor(initial: CanvaTokenRecord | null = null) {
    this.current = initial ? { ...initial } : null;
  }

  async load(): Promise<CanvaTokenRecord | null> {
    return this.current ? { ...this.current } : null;
  }

  async save(record: CanvaTokenRecord): Promise<void> {
    this.current = { ...record };
  }

  async clear(): Promise<void> {
    this.current = null;
  }
}

/**
 * AES-256-GCM encrypted local token store with 0600 file permissions and atomic swap.
 * Never logs or exposes plaintext tokens in repository directories.
 */
export class EncryptedFileTokenStore implements TokenStore {
  private readonly filePath: string;
  private readonly keyPath: string;
  private readonly explicitSecret?: string;

  constructor(options: { storePath?: string; encryptionSecret?: string } = {}) {
    const resolved = options.storePath
      ? path.resolve(options.storePath)
      : process.env.CANVA_TOKEN_STORE_PATH
        ? path.resolve(process.env.CANVA_TOKEN_STORE_PATH)
        : path.join(DEFAULT_STORE_DIR, "tokens.enc.json");
    this.filePath = resolved;
    this.keyPath = path.join(path.dirname(resolved), ".token-key");
    this.explicitSecret = options.encryptionSecret || process.env.CANVA_TOKEN_STORE_SECRET;
  }

  private async getMasterKey(): Promise<Buffer> {
    if (this.explicitSecret) {
      return crypto.scryptSync(this.explicitSecret, "canva-mcp-pro-v4-salt", 32);
    }

    const dir = path.dirname(this.keyPath);
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });

    try {
      const hex = (await fs.readFile(this.keyPath, "utf-8")).trim();
      const buf = Buffer.from(hex, "hex");
      if (buf.length === 32) return buf;
    } catch {
      // Generate key file on first run
    }

    const freshKey = crypto.randomBytes(32);
    const tmpKey = `${this.keyPath}.tmp.${process.pid}`;
    await fs.writeFile(tmpKey, freshKey.toString("hex"), { encoding: "utf-8", mode: 0o600 });
    await fs.rename(tmpKey, this.keyPath);
    await fs.chmod(this.keyPath, 0o600).catch(() => {});
    return freshKey;
  }

  async load(): Promise<CanvaTokenRecord | null> {
    try {
      const raw = await fs.readFile(this.filePath, "utf-8");
      const envelope = JSON.parse(raw) as {
        v: number;
        iv: string;
        tag: string;
        ciphertext: string;
      };
      if (envelope.v !== 1) return null;
      const key = await this.getMasterKey();
      const decipher = crypto.createDecipheriv(
        "aes-256-gcm",
        key,
        Buffer.from(envelope.iv, "base64")
      );
      decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(envelope.ciphertext, "base64")),
        decipher.final(),
      ]).toString("utf-8");
      return JSON.parse(decrypted) as CanvaTokenRecord;
    } catch (err: any) {
      if (err?.code === "ENOENT") return null;
      return null;
    }
  }

  async save(record: CanvaTokenRecord): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });

    const key = await this.getMasterKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const plaintext = Buffer.from(JSON.stringify(record), "utf-8");
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();

    const envelope = JSON.stringify(
      {
        v: 1,
        iv: iv.toString("base64"),
        tag: tag.toString("base64"),
        ciphertext: ciphertext.toString("base64"),
      },
      null,
      2
    );

    const tmpPath = `${this.filePath}.tmp.${process.pid}.${crypto.randomBytes(4).toString("hex")}`;
    await fs.writeFile(tmpPath, envelope, { encoding: "utf-8", mode: 0o600 });
    await fs.rename(tmpPath, this.filePath);
    await fs.chmod(this.filePath, 0o600).catch(() => {});
  }

  async clear(): Promise<void> {
    await fs.unlink(this.filePath).catch(() => {});
  }
}
