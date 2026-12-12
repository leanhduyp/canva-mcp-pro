import { CanvaAssetUploadJob, CanvaAutofillJob, CanvaBrandTemplate, CanvaClientInterface, CanvaCommentReply, CanvaCommentThread, CanvaDesign, CanvaDesignPage, CanvaExportJob, CanvaFolder, CanvaFolderItem, CanvaImportJob } from "./types.js";
/**
 * Explicit Mock Canva Client for offline unit/contract tests and explicitly enabled demos.
 * Never used silently in production when credentials are absent.
 */
export declare class MockCanvaClient implements CanvaClientInterface {
    private readonly designs;
    private readonly folders;
    private readonly threads;
    private readonly replies;
    private counter;
    constructor(seedDesigns?: CanvaDesign[]);
    isAuthenticated(): Promise<boolean>;
    getDesign(designId: string): Promise<CanvaDesign>;
    getDesignPages(designId: string): Promise<{
        items: CanvaDesignPage[];
    }>;
    listDesigns(opts?: {
        query?: string;
    }): Promise<{
        items: CanvaDesign[];
        continuation?: string;
    }>;
    importDesignFile(filePath: string, options?: {
        title?: string;
    }): Promise<CanvaImportJob>;
    importDesignFromUrl(url: string, title: string): Promise<CanvaImportJob>;
    getImportJob(jobId: string): Promise<CanvaImportJob>;
    exportDesign(designId: string, format?: string): Promise<CanvaExportJob>;
    getExportJob(exportId: string): Promise<CanvaExportJob>;
    uploadAssetFile(_filePath: string, assetName: string): Promise<CanvaAssetUploadJob>;
    uploadAsset(_imageUrl: string, assetName: string): Promise<CanvaAssetUploadJob>;
    getAssetUploadJob(jobId: string): Promise<CanvaAssetUploadJob>;
    getUrlAssetUploadJob(jobId: string): Promise<CanvaAssetUploadJob>;
    createFolder(name: string): Promise<CanvaFolder>;
    getFolder(folderId: string): Promise<CanvaFolder>;
    updateFolder(folderId: string, name: string): Promise<CanvaFolder>;
    deleteFolder(folderId: string): Promise<void>;
    listFolderItems(): Promise<{
        items: CanvaFolderItem[];
    }>;
    moveFolderItem(): Promise<void>;
    listBrandTemplates(): Promise<{
        items: CanvaBrandTemplate[];
    }>;
    getBrandTemplate(brandTemplateId: string): Promise<CanvaBrandTemplate>;
    getBrandTemplateDataset(): Promise<{
        dataset?: Record<string, {
            type: string;
        }>;
    }>;
    autofillBrandTemplate(_brandTemplateId: string, _data: Record<string, unknown>, title?: string): Promise<CanvaAutofillJob>;
    getAutofillJob(jobId: string): Promise<CanvaAutofillJob>;
    createCommentThread(designId: string, messagePlaintext: string): Promise<CanvaCommentThread>;
    getCommentThread(designId: string, threadId: string): Promise<CanvaCommentThread>;
    listCommentReplies(designId: string, threadId: string): Promise<{
        items: CanvaCommentReply[];
    }>;
    createCommentReply(designId: string, threadId: string, messagePlaintext: string): Promise<CanvaCommentReply>;
}
