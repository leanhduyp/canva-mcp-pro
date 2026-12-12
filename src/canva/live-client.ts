import fs from "fs/promises";
import path from "path";
import { CANVA_API_BASE_URL } from "../constants.js";
import { CanvaOAuthConfig, CanvaOAuthManager } from "./auth.js";
import {
  CanvaAuthRequiredError,
  CanvaError,
  CanvaErrorCode,
  CanvaUnsupportedCapabilityError,
} from "./errors.js";
import {
  AsyncJobStatus,
  CanvaAsset,
  CanvaAssetUploadJob,
  CanvaAutofillJob,
  CanvaBrandTemplate,
  CanvaClientInterface,
  CanvaCommentReply,
  CanvaCommentThread,
  CanvaDesign,
  CanvaDesignPage,
  CanvaExportJob,
  CanvaFolder,
  CanvaFolderItem,
  CanvaImportJob,
} from "./types.js";

export interface LiveCanvaClientOptions extends CanvaOAuthConfig {
  baseUrl?: string;
  defaultTimeoutMs?: number;
  maxRetries?: number;
  pollInitialMs?: number;
  pollMaxMs?: number;
  pollTimeoutMs?: number;
  oauthManager?: CanvaOAuthManager;
}

const MIME_BY_EXT: Record<string, string> = {
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".doc": "application/msword",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
  ".odp": "application/vnd.oasis.opendocument.presentation",
  ".odt": "application/vnd.oasis.opendocument.text",
  ".ods": "application/vnd.oasis.opendocument.spreadsheet",
  ".odg": "application/vnd.oasis.opendocument.graphics",
  ".psd": "image/vnd.adobe.photoshop",
  ".ai": "application/illustrator",
  ".key": "application/vnd.apple.keynote",
  ".pages": "application/vnd.apple.pages",
  ".numbers": "application/vnd.apple.numbers",
};

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const trimmed = headerVal.trim();
  const numericSec = Number(trimmed);
  if (Number.isFinite(numericSec) && numericSec >= 0) {
    return Math.max(numericSec * 1000, 250);
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.max(dateMs - Date.now(), 250);
  }
  return null;
}

async function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  if (signal?.aborted) {
    throw new CanvaError("CANCELLED", "Request cancelled.");
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new CanvaError("CANCELLED", "Request cancelled."));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function encodeBase64Title(raw: string, maxChars = 50): string {
  const truncated = Array.from(raw.trim() || "Untitled").slice(0, maxChars).join("");
  return Buffer.from(truncated, "utf-8").toString("base64");
}

function mapHttpStatusToErrorCode(status: number, apiCode?: string): CanvaErrorCode {
  if (apiCode === "missing_scope") return "MISSING_SCOPE";
  if (apiCode === "invalid_access_token") return "INVALID_TOKEN";
  if (status === 401) return "INVALID_TOKEN";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 429) return "RATE_LIMITED";
  if (status >= 400 && status < 500) return "BAD_REQUEST";
  return "CANVA_API_ERROR";
}

export class LiveCanvaClient implements CanvaClientInterface {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly defaultTimeoutMs: number;
  private readonly maxRetries: number;
  private readonly pollInitialMs: number;
  private readonly pollMaxMs: number;
  private readonly pollTimeoutMs: number;
  readonly oauth: CanvaOAuthManager;

  private readonly designRevisions: Map<string, { updatedAtSec: number; revision: number }> = new Map();
  private readonly inFlightRequests: Map<string, Promise<any>> = new Map();

  constructor(options: LiveCanvaClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? CANVA_API_BASE_URL).replace(/\/+$/, "");
    this.fetchFn = options.fetchImpl ?? fetch;
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 30_000;
    this.maxRetries = options.maxRetries ?? 3;
    this.pollInitialMs = options.pollInitialMs ?? 500;
    this.pollMaxMs = options.pollMaxMs ?? 5000;
    this.pollTimeoutMs = options.pollTimeoutMs ?? 120_000;
    this.oauth = options.oauthManager ?? new CanvaOAuthManager(options);
  }

  async isAuthenticated(): Promise<boolean> {
    return this.oauth.hasCredentials();
  }

  recordDesignVersion(designId: string, updatedAt: number | string, revision = 1): void {
    const sec =
      typeof updatedAt === "number"
        ? updatedAt
        : Math.floor(new Date(updatedAt).getTime() / 1000);
    if (Number.isFinite(sec)) {
      this.designRevisions.set(designId, { updatedAtSec: sec, revision });
    }
  }

  checkOptimisticLock(
    designId: string,
    currentCloudUpdatedAt?: number | string
  ): { isConflict: boolean; reason?: string } {
    const known = this.designRevisions.get(designId);
    if (!known || currentCloudUpdatedAt === undefined || currentCloudUpdatedAt === null) {
      return { isConflict: false };
    }
    const cloudSec =
      typeof currentCloudUpdatedAt === "number"
        ? currentCloudUpdatedAt
        : Math.floor(new Date(currentCloudUpdatedAt).getTime() / 1000);
    if (cloudSec > known.updatedAtSec) {
      return {
        isConflict: true,
        reason: `Design '${designId}' was modified remotely at unix=${cloudSec} (local baseline unix=${known.updatedAtSec}).`,
      };
    }
    return { isConflict: false };
  }

  /**
   * Deduplicate identical concurrent requests (e.g. accidental double tool calls).
   */
  private dedupe<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.inFlightRequests.get(key);
    if (existing) return existing as Promise<T>;
    const promise = fn().finally(() => {
      this.inFlightRequests.delete(key);
    });
    this.inFlightRequests.set(key, promise);
    return promise;
  }

  private async requestJson<T = any>(
    method: string,
    endpointPath: string,
    options: {
      requiredScopes?: string[];
      query?: Record<string, string | number | boolean | undefined>;
      body?: unknown;
      rawBody?: Uint8Array | Buffer;
      headers?: Record<string, string>;
      signal?: AbortSignal;
      timeoutMs?: number;
      dedupeKey?: string;
    } = {}
  ): Promise<T> {
    const exec = async (): Promise<T> => {
      let token = await this.oauth.getValidAccessToken(options.requiredScopes ?? []);
      const url = new URL(`${this.baseUrl}${endpointPath}`);
      if (options.query) {
        for (const [k, v] of Object.entries(options.query)) {
          if (v !== undefined && v !== "") {
            url.searchParams.set(k, String(v));
          }
        }
      }

      let attempt = 0;
      let refreshedAfter401 = false;

      while (true) {
        if (options.signal?.aborted) {
          throw new CanvaError("CANCELLED", `Request ${method} ${endpointPath} was cancelled.`);
        }

        const headers: Record<string, string> = {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          ...(options.headers ?? {}),
        };

        let reqBody: any = undefined;
        if (options.rawBody !== undefined) {
          if (!headers["Content-Type"]) {
            headers["Content-Type"] = "application/octet-stream";
          }
          reqBody = options.rawBody;
        } else if (options.body !== undefined) {
          if (!headers["Content-Type"]) {
            headers["Content-Type"] = "application/json";
          }
          reqBody = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
        }

        const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;
        const timeoutSignal = AbortSignal.timeout(timeoutMs);
        const combinedSignal = options.signal
          ? AbortSignal.any([options.signal, timeoutSignal])
          : timeoutSignal;

        let res: Response;
        try {
          res = await this.fetchFn(url.toString(), {
            method,
            headers,
            body: reqBody,
            signal: combinedSignal,
          });
        } catch (err: any) {
          if (options.signal?.aborted) {
            throw new CanvaError("CANCELLED", `Request ${method} ${endpointPath} cancelled.`, {
              cause: err,
            });
          }
          if (err?.name === "TimeoutError" || timeoutSignal.aborted) {
            if (attempt >= this.maxRetries) {
              throw new CanvaError("TIMEOUT", `Request ${method} ${endpointPath} timed out after ${timeoutMs}ms.`, {
                cause: err,
              });
            }
          } else if (attempt >= this.maxRetries) {
            throw new CanvaError("CANVA_API_ERROR", `Network error calling ${endpointPath}: ${err.message}`, {
              cause: err,
            });
          }
          attempt++;
          const jitter = Math.random() * 250;
          await sleepWithAbort(Math.min(400 * Math.pow(2, attempt) + jitter, 8000), options.signal);
          continue;
        }

        // Refresh once on 401 if refresh_token is available
        if (res.status === 401 && !refreshedAfter401) {
          try {
            const next = await this.oauth.refreshAccessToken();
            token = next.access_token;
            refreshedAfter401 = true;
            continue;
          } catch {
            // Fall through to structured error mapping
          }
        }

        if (res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) {
          const textBody = await res.text().catch(() => "");
          let errJson: any = {};
          try {
            errJson = JSON.parse(textBody);
          } catch {
            // ignore non-json
          }
          // Do not retry 429 quota_exceeded (plan quota exhausted)
          if (res.status === 429 && errJson?.code === "quota_exceeded") {
            throw new CanvaError("RATE_LIMITED", errJson.message || "Canva quota exceeded.", {
              httpStatus: 429,
              apiCode: "quota_exceeded",
              details: errJson.upsell_url ? { upsell_url: errJson.upsell_url } : undefined,
            });
          }
          if (attempt < this.maxRetries) {
            attempt++;
            const retryAfterMs = parseRetryAfterMs(res.headers.get("retry-after"));
            const backoffMs = Math.min(500 * Math.pow(2, attempt) + Math.random() * 300, 10_000);
            await sleepWithAbort(retryAfterMs ?? backoffMs, options.signal);
            continue;
          }
          throw new CanvaError(
            res.status === 429 ? "RATE_LIMITED" : "CANVA_API_ERROR",
            errJson?.message || `Canva API error (${res.status}): ${textBody || res.statusText}`,
            { httpStatus: res.status, apiCode: errJson?.code }
          );
        }

        if (res.status === 204) {
          return undefined as T;
        }

        const textBody = await res.text().catch(() => "");
        let data: any = {};
        if (textBody) {
          try {
            data = JSON.parse(textBody);
          } catch {
            data = { raw: textBody };
          }
        }

        if (!res.ok) {
          const apiCode = typeof data?.code === "string" ? data.code : undefined;
          const mappedCode = mapHttpStatusToErrorCode(res.status, apiCode);
          const msg = data?.message || data?.error_description || textBody || res.statusText;
          throw new CanvaError(mappedCode, `Canva API error (${res.status}): ${msg}`, {
            httpStatus: res.status,
            apiCode,
            details: data?.upsell_url ? { upsell_url: data.upsell_url } : undefined,
          });
        }

        return data as T;
      }
    };

    if (options.dedupeKey) {
      return this.dedupe(options.dedupeKey, exec);
    }
    return exec();
  }

  private async pollAsyncJob<TJob extends { id: string; status: AsyncJobStatus; error?: { code: string; message: string } }>(
    fetchJob: () => Promise<TJob>,
    jobLabel: string,
    signal?: AbortSignal
  ): Promise<TJob> {
    const start = Date.now();
    let delay = this.pollInitialMs;

    while (true) {
      const job = await fetchJob();
      if (job.status === "success") {
        return job;
      }
      if (job.status === "failed") {
        throw new CanvaError(
          "JOB_FAILED",
          `${jobLabel} job '${job.id}' failed (${job.error?.code || "unknown"}): ${job.error?.message || "No details provided."}`,
          { apiCode: job.error?.code, details: { jobId: job.id } }
        );
      }
      if (Date.now() - start >= this.pollTimeoutMs) {
        throw new CanvaError(
          "TIMEOUT",
          `${jobLabel} job '${job.id}' did not finish within ${this.pollTimeoutMs}ms.`
        );
      }
      await sleepWithAbort(delay, signal);
      delay = Math.min(Math.round(delay * 1.5), this.pollMaxMs);
    }
  }

  // ==================== DESIGNS ====================

  async getDesign(designId: string, signal?: AbortSignal): Promise<CanvaDesign> {
    const res = await this.requestJson<{ design: CanvaDesign }>("GET", `/designs/${encodeURIComponent(designId)}`, {
      requiredScopes: ["design:meta:read"],
      signal,
      dedupeKey: `GET:/designs/${designId}`,
    });
    const design = res.design;
    if (design?.updated_at !== undefined) {
      this.recordDesignVersion(design.id, design.updated_at);
    }
    return design;
  }

  async getDesignPages(
    designId: string,
    opts: { offset?: number; limit?: number } = {},
    signal?: AbortSignal
  ): Promise<{ items: CanvaDesignPage[] }> {
    return this.requestJson<{ items: CanvaDesignPage[] }>(
      "GET",
      `/designs/${encodeURIComponent(designId)}/pages`,
      {
        requiredScopes: ["design:content:read"],
        query: { offset: opts.offset, limit: opts.limit },
        signal,
      }
    );
  }

  async listDesigns(
    opts: {
      query?: string;
      continuation?: string;
      ownership?: "any" | "owned" | "shared";
      sort_by?: "relevance" | "modified_descending" | "modified_ascending" | "title_descending" | "title_ascending";
      limit?: number;
    } = {},
    signal?: AbortSignal
  ): Promise<{ items: CanvaDesign[]; continuation?: string }> {
    return this.requestJson<{ items: CanvaDesign[]; continuation?: string }>("GET", "/designs", {
      requiredScopes: ["design:meta:read"],
      query: {
        query: opts.query,
        continuation: opts.continuation,
        ownership: opts.ownership,
        sort_by: opts.sort_by,
        limit: opts.limit,
      },
      signal,
    });
  }

  async listAllDesigns(
    opts: { query?: string; maxPages?: number; limit?: number } = {},
    signal?: AbortSignal
  ): Promise<CanvaDesign[]> {
    const items: CanvaDesign[] = [];
    let continuation: string | undefined;
    const maxPages = opts.maxPages ?? 20;
    for (let page = 0; page < maxPages; page++) {
      const res = await this.listDesigns({ query: opts.query, continuation, limit: opts.limit }, signal);
      items.push(...(res.items ?? []));
      if (!res.continuation) break;
      continuation = res.continuation;
    }
    return items;
  }

  // ==================== DESIGN IMPORTS ====================

  async importDesignFile(
    filePath: string,
    options: { title?: string; mimeType?: string } = {},
    signal?: AbortSignal
  ): Promise<CanvaImportJob> {
    const resolved = path.resolve(filePath);
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      throw new CanvaError("BAD_REQUEST", `Import target is not a file: '${resolved}'`);
    }
    if (stat.size === 0) {
      throw new CanvaError("BAD_REQUEST", `Cannot import empty file: '${resolved}'`);
    }
    if (stat.size > 100 * 1024 * 1024) {
      throw new CanvaError("BAD_REQUEST", `File exceeds 100 MB import threshold (${stat.size} bytes).`);
    }

    const ext = path.extname(resolved).toLowerCase();
    const mimeType = options.mimeType ?? MIME_BY_EXT[ext];
    const fileBytes = await fs.readFile(resolved);

    // Basic magic-byte integrity check for Office OpenXML (.pptx/.docx/.xlsx) & PDF
    if ((ext === ".pptx" || ext === ".docx" || ext === ".xlsx") && !(fileBytes[0] === 0x50 && fileBytes[1] === 0x4b)) {
      throw new CanvaError("BAD_REQUEST", `File '${resolved}' does not have valid ZIP/OOXML signature.`);
    }
    if (ext === ".pdf" && !fileBytes.subarray(0, 5).toString("ascii").startsWith("%PDF-")) {
      throw new CanvaError("BAD_REQUEST", `File '${resolved}' does not have valid %PDF- header.`);
    }

    const title = options.title || path.basename(resolved, ext);
    const metadata: Record<string, string> = {
      title_base64: encodeBase64Title(title, 50),
    };
    if (mimeType) metadata.mime_type = mimeType;

    const dedupeKey = `POST:/imports:${resolved}:${stat.mtimeMs}:${stat.size}`;
    const created = await this.requestJson<{ job: CanvaImportJob }>("POST", "/imports", {
      requiredScopes: ["design:content:write"],
      headers: {
        "Content-Type": "application/octet-stream",
        "Import-Metadata": JSON.stringify(metadata),
      },
      rawBody: fileBytes,
      signal,
      timeoutMs: 60_000,
      dedupeKey,
    });

    if (created.job.status === "success") return created.job;
    return this.pollAsyncJob(() => this.getImportJob(created.job.id, signal), "Design import", signal);
  }

  async importDesignFromUrl(
    url: string,
    title: string,
    mimeType?: string,
    signal?: AbortSignal
  ): Promise<CanvaImportJob> {
    const body: Record<string, string> = { title: Array.from(title).slice(0, 255).join(""), url };
    if (mimeType) body.mime_type = mimeType;

    const created = await this.requestJson<{ job: CanvaImportJob }>("POST", "/url-imports", {
      requiredScopes: ["design:content:write"],
      body,
      signal,
      dedupeKey: `POST:/url-imports:${url}:${title}`,
    });
    if (created.job.status === "success") return created.job;
    return this.pollAsyncJob(() => this.getUrlImportJob(created.job.id, signal), "URL design import", signal);
  }

  async getImportJob(jobId: string, signal?: AbortSignal): Promise<CanvaImportJob> {
    const res = await this.requestJson<{ job: CanvaImportJob }>("GET", `/imports/${encodeURIComponent(jobId)}`, {
      requiredScopes: ["design:content:write"],
      signal,
    });
    return res.job;
  }

  async getUrlImportJob(jobId: string, signal?: AbortSignal): Promise<CanvaImportJob> {
    const res = await this.requestJson<{ job: CanvaImportJob }>("GET", `/url-imports/${encodeURIComponent(jobId)}`, {
      requiredScopes: ["design:content:write"],
      signal,
    });
    return res.job;
  }

  // ==================== DESIGN EXPORTS ====================

  async exportDesign(
    designId: string,
    format: "pptx" | "pdf" | "png" | "jpg" | "gif" | "mp4" = "pptx",
    options: { quality?: number; export_quality?: "regular" | "pro"; pages?: number[]; width?: number; height?: number } = {},
    signal?: AbortSignal
  ): Promise<CanvaExportJob> {
    const formatObj: Record<string, unknown> = { type: format };
    if (format === "jpg") {
      formatObj.quality = options.quality ?? 90;
    }
    if (options.export_quality) formatObj.export_quality = options.export_quality;
    if (options.pages) formatObj.pages = options.pages;
    if (options.width) formatObj.width = options.width;
    if (options.height) formatObj.height = options.height;

    const created = await this.requestJson<{ job: CanvaExportJob }>("POST", "/exports", {
      requiredScopes: ["design:content:read"],
      body: {
        design_id: designId,
        format: formatObj,
      },
      signal,
      dedupeKey: `POST:/exports:${designId}:${JSON.stringify(formatObj)}`,
    });

    if (created.job.status === "success") return created.job;
    return this.pollAsyncJob(() => this.getExportJob(created.job.id, signal), "Design export", signal);
  }

  async getExportJob(exportId: string, signal?: AbortSignal): Promise<CanvaExportJob> {
    const res = await this.requestJson<{ job: CanvaExportJob }>("GET", `/exports/${encodeURIComponent(exportId)}`, {
      requiredScopes: ["design:content:read"],
      signal,
    });
    return res.job;
  }

  // ==================== ASSETS ====================

  async uploadAssetFile(filePath: string, assetName: string, signal?: AbortSignal): Promise<CanvaAssetUploadJob> {
    const resolved = path.resolve(filePath);
    const bytes = await fs.readFile(resolved);
    const created = await this.requestJson<{ job: CanvaAssetUploadJob }>("POST", "/asset-uploads", {
      requiredScopes: ["asset:write"],
      headers: {
        "Content-Type": "application/octet-stream",
        "Asset-Upload-Metadata": JSON.stringify({ name_base64: encodeBase64Title(assetName, 50) }),
      },
      rawBody: bytes,
      signal,
      timeoutMs: 60_000,
    });
    if (created.job.status === "success") return created.job;
    return this.pollAsyncJob(() => this.getAssetUploadJob(created.job.id, signal), "Asset upload", signal);
  }

  async getAssetUploadJob(jobId: string, signal?: AbortSignal): Promise<CanvaAssetUploadJob> {
    const res = await this.requestJson<{ job: CanvaAssetUploadJob }>(
      "GET",
      `/asset-uploads/${encodeURIComponent(jobId)}`,
      { requiredScopes: ["asset:read"], signal }
    );
    return res.job;
  }

  async uploadAsset(imageUrl: string, assetName: string, signal?: AbortSignal): Promise<CanvaAssetUploadJob> {
    const created = await this.requestJson<{ job: CanvaAssetUploadJob }>("POST", "/url-asset-uploads", {
      requiredScopes: ["asset:write"],
      body: {
        name: Array.from(assetName).slice(0, 255).join(""),
        url: imageUrl,
      },
      signal,
      dedupeKey: `POST:/url-asset-uploads:${imageUrl}:${assetName}`,
    });
    if (created.job.status === "success") return created.job;
    return this.pollAsyncJob(() => this.getUrlAssetUploadJob(created.job.id, signal), "URL asset upload", signal);
  }

  async getUrlAssetUploadJob(jobId: string, signal?: AbortSignal): Promise<CanvaAssetUploadJob> {
    const res = await this.requestJson<{ job: CanvaAssetUploadJob }>(
      "GET",
      `/url-asset-uploads/${encodeURIComponent(jobId)}`,
      { requiredScopes: ["asset:read"], signal }
    );
    return res.job;
  }

  async getAsset(assetId: string, signal?: AbortSignal): Promise<CanvaAsset> {
    const res = await this.requestJson<{ asset: CanvaAsset }>("GET", `/assets/${encodeURIComponent(assetId)}`, {
      requiredScopes: ["asset:read"],
      signal,
    });
    return res.asset;
  }

  // ==================== FOLDERS ====================

  async createFolder(name: string, parentFolderId = "root", signal?: AbortSignal): Promise<CanvaFolder> {
    const res = await this.requestJson<{ folder: CanvaFolder }>("POST", "/folders", {
      requiredScopes: ["folder:write"],
      body: { name, parent_folder_id: parentFolderId },
      signal,
    });
    return res.folder;
  }

  async getFolder(folderId: string, signal?: AbortSignal): Promise<CanvaFolder> {
    const res = await this.requestJson<{ folder: CanvaFolder }>("GET", `/folders/${encodeURIComponent(folderId)}`, {
      requiredScopes: ["folder:read"],
      signal,
    });
    return res.folder;
  }

  async updateFolder(folderId: string, name: string, signal?: AbortSignal): Promise<CanvaFolder> {
    const res = await this.requestJson<{ folder: CanvaFolder }>(
      "PATCH",
      `/folders/${encodeURIComponent(folderId)}`,
      {
        requiredScopes: ["folder:write"],
        body: { name },
        signal,
      }
    );
    return res.folder;
  }

  async deleteFolder(folderId: string, signal?: AbortSignal): Promise<void> {
    await this.requestJson("DELETE", `/folders/${encodeURIComponent(folderId)}`, {
      requiredScopes: ["folder:write"],
      signal,
    });
  }

  async listFolderItems(
    folderId: string,
    opts: { continuation?: string; item_types?: Array<"design" | "folder" | "image"> } = {},
    signal?: AbortSignal
  ): Promise<{ items: CanvaFolderItem[]; continuation?: string }> {
    return this.requestJson<{ items: CanvaFolderItem[]; continuation?: string }>(
      "GET",
      `/folders/${encodeURIComponent(folderId)}/items`,
      {
        requiredScopes: ["folder:read"],
        query: {
          continuation: opts.continuation,
          item_types: opts.item_types?.join(","),
        },
        signal,
      }
    );
  }

  async moveFolderItem(itemId: string, toFolderId: string, signal?: AbortSignal): Promise<void> {
    await this.requestJson("POST", "/folders/move", {
      requiredScopes: ["folder:write"],
      body: { item_id: itemId, to_folder_id: toFolderId },
      signal,
    });
  }

  // ==================== BRAND TEMPLATES & AUTOFILL ====================

  async listBrandTemplates(
    opts: { query?: string; continuation?: string; limit?: number; dataset?: "any" | "non_empty" } = {},
    signal?: AbortSignal
  ): Promise<{ items: CanvaBrandTemplate[]; continuation?: string }> {
    return this.requestJson<{ items: CanvaBrandTemplate[]; continuation?: string }>("GET", "/brand-templates", {
      requiredScopes: ["brandtemplate:meta:read"],
      query: {
        query: opts.query,
        continuation: opts.continuation,
        limit: opts.limit,
        dataset: opts.dataset,
      },
      signal,
    });
  }

  async getBrandTemplate(brandTemplateId: string, signal?: AbortSignal): Promise<CanvaBrandTemplate> {
    const res = await this.requestJson<{ brand_template: CanvaBrandTemplate }>(
      "GET",
      `/brand-templates/${encodeURIComponent(brandTemplateId)}`,
      { requiredScopes: ["brandtemplate:meta:read"], signal }
    );
    return res.brand_template;
  }

  async getBrandTemplateDataset(
    brandTemplateId: string,
    signal?: AbortSignal
  ): Promise<{ dataset?: Record<string, { type: string }> }> {
    return this.requestJson<{ dataset?: Record<string, { type: string }> }>(
      "GET",
      `/brand-templates/${encodeURIComponent(brandTemplateId)}/dataset`,
      { requiredScopes: ["brandtemplate:content:read"], signal }
    );
  }

  async autofillBrandTemplate(
    brandTemplateId: string,
    data: Record<string, unknown>,
    title?: string,
    signal?: AbortSignal
  ): Promise<CanvaAutofillJob> {
    const body: Record<string, unknown> = {
      brand_template_id: brandTemplateId,
      data,
    };
    if (title) body.title = title;

    const created = await this.requestJson<{ job: CanvaAutofillJob }>("POST", "/autofills", {
      requiredScopes: ["brandtemplate:content:read", "design:content:write"],
      body,
      signal,
    });
    if (created.job.status === "success") return created.job;
    return this.pollAsyncJob(() => this.getAutofillJob(created.job.id, signal), "Brand template autofill", signal);
  }

  async getAutofillJob(jobId: string, signal?: AbortSignal): Promise<CanvaAutofillJob> {
    const res = await this.requestJson<{ job: CanvaAutofillJob }>(
      "GET",
      `/autofills/${encodeURIComponent(jobId)}`,
      { requiredScopes: ["brandtemplate:content:read"], signal }
    );
    return res.job;
  }

  // ==================== COMMENTS & REPLIES (PREVIEW API) ====================

  async createCommentThread(
    designId: string,
    messagePlaintext: string,
    assigneeId?: string,
    signal?: AbortSignal
  ): Promise<CanvaCommentThread> {
    const body: Record<string, string> = { message_plaintext: messagePlaintext };
    if (assigneeId) body.assignee_id = assigneeId;
    const res = await this.requestJson<{ thread: CanvaCommentThread }>(
      "POST",
      `/designs/${encodeURIComponent(designId)}/comments`,
      { requiredScopes: ["comment:write"], body, signal }
    );
    return res.thread;
  }

  async getCommentThread(designId: string, threadId: string, signal?: AbortSignal): Promise<CanvaCommentThread> {
    const res = await this.requestJson<{ thread: CanvaCommentThread }>(
      "GET",
      `/designs/${encodeURIComponent(designId)}/comments/${encodeURIComponent(threadId)}`,
      { requiredScopes: ["comment:read"], signal }
    );
    return res.thread;
  }

  async listCommentReplies(
    designId: string,
    threadId: string,
    opts: { limit?: number; continuation?: string } = {},
    signal?: AbortSignal
  ): Promise<{ items: CanvaCommentReply[]; continuation?: string }> {
    return this.requestJson<{ items: CanvaCommentReply[]; continuation?: string }>(
      "GET",
      `/designs/${encodeURIComponent(designId)}/comments/${encodeURIComponent(threadId)}/replies`,
      {
        requiredScopes: ["comment:read"],
        query: { limit: opts.limit, continuation: opts.continuation },
        signal,
      }
    );
  }

  async createCommentReply(
    designId: string,
    threadId: string,
    messagePlaintext: string,
    signal?: AbortSignal
  ): Promise<CanvaCommentReply> {
    const res = await this.requestJson<{ reply: CanvaCommentReply }>(
      "POST",
      `/designs/${encodeURIComponent(designId)}/comments/${encodeURIComponent(threadId)}/replies`,
      {
        requiredScopes: ["comment:write"],
        body: { message_plaintext: messagePlaintext },
        signal,
      }
    );
    return res.reply;
  }

  // ==================== UNSUPPORTED CANVA CAPABILITIES ====================

  async getBrandKits(): Promise<never> {
    if (!(await this.isAuthenticated())) {
      throw new CanvaAuthRequiredError();
    }
    throw new CanvaUnsupportedCapabilityError(
      "BRAND_KITS_ENDPOINT_UNAVAILABLE",
      "Canva Connect REST API v1 does not provide a /v1/brand-kits endpoint for reading brand colors or fonts. Use /v1/brand-templates or local Taste Palettes instead."
    );
  }

  async listAllDesignCommentThreads(): Promise<never> {
    if (!(await this.isAuthenticated())) {
      throw new CanvaAuthRequiredError();
    }
    throw new CanvaUnsupportedCapabilityError(
      "LIST_ALL_THREADS_UNAVAILABLE",
      "Canva Connect REST API v1 does not provide a GET /v1/designs/{designId}/comments endpoint to list all threads without a thread_id. Supply thread_id to inspect a comment thread and its replies."
    );
  }

  async getOAuth2Metadata() {
    return this.oauth.getOAuthMetadata();
  }
}
