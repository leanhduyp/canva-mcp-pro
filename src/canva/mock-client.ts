import {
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

/**
 * Explicit Mock Canva Client for offline unit/contract tests and explicitly enabled demos.
 * Never used silently in production when credentials are absent.
 */
export class MockCanvaClient implements CanvaClientInterface {
  private readonly designs: Map<string, CanvaDesign> = new Map();
  private readonly folders: Map<string, CanvaFolder> = new Map();
  private readonly threads: Map<string, CanvaCommentThread> = new Map();
  private readonly replies: Map<string, CanvaCommentReply[]> = new Map();
  private counter = 1;

  constructor(seedDesigns: CanvaDesign[] = []) {
    for (const d of seedDesigns) {
      this.designs.set(d.id, d);
    }
  }

  async isAuthenticated(): Promise<boolean> {
    return true;
  }

  async getDesign(designId: string): Promise<CanvaDesign> {
    const existing = this.designs.get(designId);
    if (existing) return existing;
    const now = Math.floor(Date.now() / 1000);
    return {
      id: designId,
      title: `Mock Design ${designId}`,
      owner: { user_id: "mock_user", team_id: "mock_team" },
      urls: {
        edit_url: `https://www.canva.com/d/${designId}`,
        view_url: `https://www.canva.com/design/${designId}/view`,
      },
      created_at: now - 3600,
      updated_at: now,
      page_count: 1,
      design_types: ["presentation"],
    };
  }

  async getDesignPages(designId: string): Promise<{ items: CanvaDesignPage[] }> {
    const d = await this.getDesign(designId);
    const count = d.page_count ?? 1;
    return {
      items: Array.from({ length: count }, (_, idx) => ({
        id: `page_${idx + 1}`,
        page_number: idx + 1,
        design_type: "presentation",
        dimensions: { width: 1920, height: 1080 },
      })),
    };
  }

  async listDesigns(opts: { query?: string } = {}): Promise<{ items: CanvaDesign[]; continuation?: string }> {
    const all = Array.from(this.designs.values());
    const filtered = opts.query
      ? all.filter((d) => (d.title ?? "").toLowerCase().includes(opts.query!.toLowerCase()))
      : all;
    return { items: filtered };
  }

  async importDesignFile(filePath: string, options: { title?: string } = {}): Promise<CanvaImportJob> {
    const id = `mock_design_${this.counter++}`;
    const now = Math.floor(Date.now() / 1000);
    const design: CanvaDesign = {
      id,
      title: options.title || filePath.split(/[\\/]/).pop() || "Imported Design",
      owner: { user_id: "mock_user", team_id: "mock_team" },
      urls: {
        edit_url: `https://www.canva.com/d/${id}`,
        view_url: `https://www.canva.com/design/${id}/view`,
      },
      created_at: now,
      updated_at: now,
      design_types: ["presentation"],
    };
    this.designs.set(id, design);
    return {
      id: `mock_import_${this.counter}`,
      status: "success",
      result: { designs: [design] },
    };
  }

  async importDesignFromUrl(url: string, title: string): Promise<CanvaImportJob> {
    return this.importDesignFile(url, { title });
  }

  async getImportJob(jobId: string): Promise<CanvaImportJob> {
    return { id: jobId, status: "success", result: { designs: [] } };
  }

  async exportDesign(designId: string, format = "pptx"): Promise<CanvaExportJob> {
    return {
      id: `mock_export_${this.counter++}`,
      status: "success",
      urls: [`https://mock-export.local/${designId}.${format}`],
    };
  }

  async getExportJob(exportId: string): Promise<CanvaExportJob> {
    return { id: exportId, status: "success", urls: [] };
  }

  async uploadAssetFile(_filePath: string, assetName: string): Promise<CanvaAssetUploadJob> {
    const now = Math.floor(Date.now() / 1000);
    return {
      id: `mock_asset_job_${this.counter++}`,
      status: "success",
      asset: {
        type: "image",
        id: `mock_asset_${this.counter}`,
        name: assetName,
        tags: [],
        created_at: now,
        updated_at: now,
        owner: { user_id: "mock_user", team_id: "mock_team" },
      },
    };
  }

  async uploadAsset(_imageUrl: string, assetName: string): Promise<CanvaAssetUploadJob> {
    return this.uploadAssetFile("url", assetName);
  }

  async getAssetUploadJob(jobId: string): Promise<CanvaAssetUploadJob> {
    return { id: jobId, status: "success" };
  }

  async getUrlAssetUploadJob(jobId: string): Promise<CanvaAssetUploadJob> {
    return { id: jobId, status: "success" };
  }

  async createFolder(name: string): Promise<CanvaFolder> {
    const id = `mock_folder_${this.counter++}`;
    const now = Math.floor(Date.now() / 1000);
    const folder = { id, name, created_at: now, updated_at: now };
    this.folders.set(id, folder);
    return folder;
  }

  async getFolder(folderId: string): Promise<CanvaFolder> {
    const existing = this.folders.get(folderId);
    if (existing) return existing;
    const now = Math.floor(Date.now() / 1000);
    return { id: folderId, name: "Mock Folder", created_at: now, updated_at: now };
  }

  async updateFolder(folderId: string, name: string): Promise<CanvaFolder> {
    const f = await this.getFolder(folderId);
    const updated = { ...f, name, updated_at: Math.floor(Date.now() / 1000) };
    this.folders.set(folderId, updated);
    return updated;
  }

  async deleteFolder(folderId: string): Promise<void> {
    this.folders.delete(folderId);
  }

  async listFolderItems(): Promise<{ items: CanvaFolderItem[] }> {
    return {
      items: Array.from(this.folders.values()).map((folder) => ({ type: "folder", folder })),
    };
  }

  async moveFolderItem(): Promise<void> {}

  async listBrandTemplates(): Promise<{ items: CanvaBrandTemplate[] }> {
    return { items: [] };
  }

  async getBrandTemplate(brandTemplateId: string): Promise<CanvaBrandTemplate> {
    const now = Math.floor(Date.now() / 1000);
    return {
      id: brandTemplateId,
      title: "Mock Brand Template",
      view_url: `https://www.canva.com/templates/${brandTemplateId}/view`,
      create_url: `https://www.canva.com/templates/${brandTemplateId}/create`,
      created_at: now,
      updated_at: now,
    };
  }

  async getBrandTemplateDataset(): Promise<{ dataset?: Record<string, { type: string }> }> {
    return { dataset: {} };
  }

  async autofillBrandTemplate(_brandTemplateId: string, _data: Record<string, unknown>, title?: string): Promise<CanvaAutofillJob> {
    const id = `mock_autofill_design_${this.counter++}`;
    const now = Math.floor(Date.now() / 1000);
    return {
      id: `mock_autofill_job_${this.counter}`,
      status: "success",
      result: {
        type: "create_design",
        design: {
          id,
          title: title || "Mock Autofilled Design",
          owner: { user_id: "mock_user", team_id: "mock_team" },
          urls: {
            edit_url: `https://www.canva.com/d/${id}`,
            view_url: `https://www.canva.com/design/${id}/view`,
          },
          created_at: now,
          updated_at: now,
        },
      },
    };
  }

  async getAutofillJob(jobId: string): Promise<CanvaAutofillJob> {
    return { id: jobId, status: "success" };
  }

  async createCommentThread(designId: string, messagePlaintext: string): Promise<CanvaCommentThread> {
    const id = `mock_thread_${this.counter++}`;
    const thread: CanvaCommentThread = {
      id,
      design_id: designId,
      thread_type: { type: "comment", content: { plaintext: messagePlaintext } },
      created_at: Math.floor(Date.now() / 1000),
    };
    this.threads.set(`${designId}:${id}`, thread);
    return thread;
  }

  async getCommentThread(designId: string, threadId: string): Promise<CanvaCommentThread> {
    const existing = this.threads.get(`${designId}:${threadId}`);
    if (existing) return existing;
    return {
      id: threadId,
      design_id: designId,
      thread_type: { type: "comment", content: { plaintext: "" } },
    };
  }

  async listCommentReplies(designId: string, threadId: string): Promise<{ items: CanvaCommentReply[] }> {
    return { items: this.replies.get(`${designId}:${threadId}`) ?? [] };
  }

  async createCommentReply(designId: string, threadId: string, messagePlaintext: string): Promise<CanvaCommentReply> {
    const reply: CanvaCommentReply = {
      id: `mock_reply_${this.counter++}`,
      design_id: designId,
      thread_id: threadId,
      content: { plaintext: messagePlaintext },
      created_at: Math.floor(Date.now() / 1000),
    };
    const key = `${designId}:${threadId}`;
    this.replies.set(key, [...(this.replies.get(key) ?? []), reply]);
    return reply;
  }
}
