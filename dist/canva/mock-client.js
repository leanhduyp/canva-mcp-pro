/**
 * Explicit Mock Canva Client for offline unit/contract tests and explicitly enabled demos.
 * Never used silently in production when credentials are absent.
 */
export class MockCanvaClient {
    designs = new Map();
    folders = new Map();
    threads = new Map();
    replies = new Map();
    counter = 1;
    constructor(seedDesigns = []) {
        for (const d of seedDesigns) {
            this.designs.set(d.id, d);
        }
    }
    async isAuthenticated() {
        return true;
    }
    async getDesign(designId) {
        const existing = this.designs.get(designId);
        if (existing)
            return existing;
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
    async getDesignPages(designId) {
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
    async listDesigns(opts = {}) {
        const all = Array.from(this.designs.values());
        const filtered = opts.query
            ? all.filter((d) => (d.title ?? "").toLowerCase().includes(opts.query.toLowerCase()))
            : all;
        return { items: filtered };
    }
    async importDesignFile(filePath, options = {}) {
        const id = `mock_design_${this.counter++}`;
        const now = Math.floor(Date.now() / 1000);
        const design = {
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
    async importDesignFromUrl(url, title) {
        return this.importDesignFile(url, { title });
    }
    async getImportJob(jobId) {
        return { id: jobId, status: "success", result: { designs: [] } };
    }
    async exportDesign(designId, format = "pptx") {
        return {
            id: `mock_export_${this.counter++}`,
            status: "success",
            urls: [`https://mock-export.local/${designId}.${format}`],
        };
    }
    async getExportJob(exportId) {
        return { id: exportId, status: "success", urls: [] };
    }
    async uploadAssetFile(_filePath, assetName) {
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
    async uploadAsset(_imageUrl, assetName) {
        return this.uploadAssetFile("url", assetName);
    }
    async getAssetUploadJob(jobId) {
        return { id: jobId, status: "success" };
    }
    async getUrlAssetUploadJob(jobId) {
        return { id: jobId, status: "success" };
    }
    async createFolder(name) {
        const id = `mock_folder_${this.counter++}`;
        const now = Math.floor(Date.now() / 1000);
        const folder = { id, name, created_at: now, updated_at: now };
        this.folders.set(id, folder);
        return folder;
    }
    async getFolder(folderId) {
        const existing = this.folders.get(folderId);
        if (existing)
            return existing;
        const now = Math.floor(Date.now() / 1000);
        return { id: folderId, name: "Mock Folder", created_at: now, updated_at: now };
    }
    async updateFolder(folderId, name) {
        const f = await this.getFolder(folderId);
        const updated = { ...f, name, updated_at: Math.floor(Date.now() / 1000) };
        this.folders.set(folderId, updated);
        return updated;
    }
    async deleteFolder(folderId) {
        this.folders.delete(folderId);
    }
    async listFolderItems() {
        return {
            items: Array.from(this.folders.values()).map((folder) => ({ type: "folder", folder })),
        };
    }
    async moveFolderItem() { }
    async listBrandTemplates() {
        return { items: [] };
    }
    async getBrandTemplate(brandTemplateId) {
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
    async getBrandTemplateDataset() {
        return { dataset: {} };
    }
    async autofillBrandTemplate(_brandTemplateId, _data, title) {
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
    async getAutofillJob(jobId) {
        return { id: jobId, status: "success" };
    }
    async createCommentThread(designId, messagePlaintext) {
        const id = `mock_thread_${this.counter++}`;
        const thread = {
            id,
            design_id: designId,
            thread_type: { type: "comment", content: { plaintext: messagePlaintext } },
            created_at: Math.floor(Date.now() / 1000),
        };
        this.threads.set(`${designId}:${id}`, thread);
        return thread;
    }
    async getCommentThread(designId, threadId) {
        const existing = this.threads.get(`${designId}:${threadId}`);
        if (existing)
            return existing;
        return {
            id: threadId,
            design_id: designId,
            thread_type: { type: "comment", content: { plaintext: "" } },
        };
    }
    async listCommentReplies(designId, threadId) {
        return { items: this.replies.get(`${designId}:${threadId}`) ?? [] };
    }
    async createCommentReply(designId, threadId, messagePlaintext) {
        const reply = {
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
//# sourceMappingURL=mock-client.js.map