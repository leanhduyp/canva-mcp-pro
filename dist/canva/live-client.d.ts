import { CanvaOAuthConfig, CanvaOAuthManager } from "./auth.js";
import { CanvaAsset, CanvaAssetUploadJob, CanvaAutofillJob, CanvaBrandTemplate, CanvaClientInterface, CanvaCommentReply, CanvaCommentThread, CanvaDesign, CanvaDesignPage, CanvaExportJob, CanvaFolder, CanvaFolderItem, CanvaImportJob } from "./types.js";
export interface LiveCanvaClientOptions extends CanvaOAuthConfig {
    baseUrl?: string;
    defaultTimeoutMs?: number;
    maxRetries?: number;
    pollInitialMs?: number;
    pollMaxMs?: number;
    pollTimeoutMs?: number;
    oauthManager?: CanvaOAuthManager;
}
export declare class LiveCanvaClient implements CanvaClientInterface {
    private readonly baseUrl;
    private readonly fetchFn;
    private readonly defaultTimeoutMs;
    private readonly maxRetries;
    private readonly pollInitialMs;
    private readonly pollMaxMs;
    private readonly pollTimeoutMs;
    readonly oauth: CanvaOAuthManager;
    private readonly designRevisions;
    private readonly inFlightRequests;
    constructor(options?: LiveCanvaClientOptions);
    isAuthenticated(): Promise<boolean>;
    recordDesignVersion(designId: string, updatedAt: number | string, revision?: number): void;
    checkOptimisticLock(designId: string, currentCloudUpdatedAt?: number | string): {
        isConflict: boolean;
        reason?: string;
    };
    /**
     * Deduplicate identical concurrent requests (e.g. accidental double tool calls).
     */
    private dedupe;
    private requestJson;
    private pollAsyncJob;
    getDesign(designId: string, signal?: AbortSignal): Promise<CanvaDesign>;
    getDesignPages(designId: string, opts?: {
        offset?: number;
        limit?: number;
    }, signal?: AbortSignal): Promise<{
        items: CanvaDesignPage[];
    }>;
    listDesigns(opts?: {
        query?: string;
        continuation?: string;
        ownership?: "any" | "owned" | "shared";
        sort_by?: "relevance" | "modified_descending" | "modified_ascending" | "title_descending" | "title_ascending";
        limit?: number;
    }, signal?: AbortSignal): Promise<{
        items: CanvaDesign[];
        continuation?: string;
    }>;
    listAllDesigns(opts?: {
        query?: string;
        maxPages?: number;
        limit?: number;
    }, signal?: AbortSignal): Promise<CanvaDesign[]>;
    importDesignFile(filePath: string, options?: {
        title?: string;
        mimeType?: string;
    }, signal?: AbortSignal): Promise<CanvaImportJob>;
    importDesignFromUrl(url: string, title: string, mimeType?: string, signal?: AbortSignal): Promise<CanvaImportJob>;
    getImportJob(jobId: string, signal?: AbortSignal): Promise<CanvaImportJob>;
    getUrlImportJob(jobId: string, signal?: AbortSignal): Promise<CanvaImportJob>;
    exportDesign(designId: string, format?: "pptx" | "pdf" | "png" | "jpg" | "gif" | "mp4", options?: {
        quality?: number;
        export_quality?: "regular" | "pro";
        pages?: number[];
        width?: number;
        height?: number;
    }, signal?: AbortSignal): Promise<CanvaExportJob>;
    getExportJob(exportId: string, signal?: AbortSignal): Promise<CanvaExportJob>;
    uploadAssetFile(filePath: string, assetName: string, signal?: AbortSignal): Promise<CanvaAssetUploadJob>;
    getAssetUploadJob(jobId: string, signal?: AbortSignal): Promise<CanvaAssetUploadJob>;
    uploadAsset(imageUrl: string, assetName: string, signal?: AbortSignal): Promise<CanvaAssetUploadJob>;
    getUrlAssetUploadJob(jobId: string, signal?: AbortSignal): Promise<CanvaAssetUploadJob>;
    getAsset(assetId: string, signal?: AbortSignal): Promise<CanvaAsset>;
    createFolder(name: string, parentFolderId?: string, signal?: AbortSignal): Promise<CanvaFolder>;
    getFolder(folderId: string, signal?: AbortSignal): Promise<CanvaFolder>;
    updateFolder(folderId: string, name: string, signal?: AbortSignal): Promise<CanvaFolder>;
    deleteFolder(folderId: string, signal?: AbortSignal): Promise<void>;
    listFolderItems(folderId: string, opts?: {
        continuation?: string;
        item_types?: Array<"design" | "folder" | "image">;
    }, signal?: AbortSignal): Promise<{
        items: CanvaFolderItem[];
        continuation?: string;
    }>;
    moveFolderItem(itemId: string, toFolderId: string, signal?: AbortSignal): Promise<void>;
    listBrandTemplates(opts?: {
        query?: string;
        continuation?: string;
        limit?: number;
        dataset?: "any" | "non_empty";
    }, signal?: AbortSignal): Promise<{
        items: CanvaBrandTemplate[];
        continuation?: string;
    }>;
    getBrandTemplate(brandTemplateId: string, signal?: AbortSignal): Promise<CanvaBrandTemplate>;
    getBrandTemplateDataset(brandTemplateId: string, signal?: AbortSignal): Promise<{
        dataset?: Record<string, {
            type: string;
        }>;
    }>;
    autofillBrandTemplate(brandTemplateId: string, data: Record<string, unknown>, title?: string, signal?: AbortSignal): Promise<CanvaAutofillJob>;
    getAutofillJob(jobId: string, signal?: AbortSignal): Promise<CanvaAutofillJob>;
    createCommentThread(designId: string, messagePlaintext: string, assigneeId?: string, signal?: AbortSignal): Promise<CanvaCommentThread>;
    getCommentThread(designId: string, threadId: string, signal?: AbortSignal): Promise<CanvaCommentThread>;
    listCommentReplies(designId: string, threadId: string, opts?: {
        limit?: number;
        continuation?: string;
    }, signal?: AbortSignal): Promise<{
        items: CanvaCommentReply[];
        continuation?: string;
    }>;
    createCommentReply(designId: string, threadId: string, messagePlaintext: string, signal?: AbortSignal): Promise<CanvaCommentReply>;
    getBrandKits(): Promise<never>;
    listAllDesignCommentThreads(): Promise<never>;
    getOAuth2Metadata(): Promise<{
        protocol: string;
        authorization_endpoint: string;
        token_endpoint: string;
        revocation_endpoint: string;
        introspection_endpoint: string;
        code_challenge_methods_supported: string[];
        grant_types_supported: string[];
        response_types_supported: string[];
        scopes_supported: ("asset:read" | "asset:write" | "brandtemplate:content:read" | "brandtemplate:content:write" | "brandtemplate:meta:read" | "collaboration:event" | "comment:read" | "comment:write" | "design:content:read" | "design:content:write" | "design:meta:read" | "design:meta:write" | "email" | "folder:permission:write" | "folder:read" | "folder:write" | "openid" | "profile" | "profile:read")[];
        client_auth_methods_supported: string[];
        authentication_status: string;
        token_expires_at: string | null;
        granted_scopes: string[] | null;
    }>;
}
