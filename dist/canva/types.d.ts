/**
 * TypeScript types aligned with the official Canva Connect REST API v1 OpenAPI specification.
 */
export interface CanvaDesignLinks {
    edit_url: string;
    view_url: string;
}
export interface CanvaThumbnail {
    width: number;
    height: number;
    url: string;
}
export interface CanvaTeamUserSummary {
    user_id: string;
    team_id: string;
}
export interface CanvaDesign {
    id: string;
    title?: string;
    owner: CanvaTeamUserSummary;
    urls: CanvaDesignLinks;
    created_at: number;
    updated_at: number;
    thumbnail?: CanvaThumbnail;
    page_count?: number;
    design_types?: string[];
}
export interface CanvaDesignPage {
    id?: string;
    page_number: number;
    design_type: string;
    dimensions?: {
        width: number;
        height: number;
    };
    thumbnail?: CanvaThumbnail;
}
export type AsyncJobStatus = "in_progress" | "success" | "failed";
export interface CanvaJobError {
    code: string;
    message: string;
}
export interface CanvaImportJob {
    id: string;
    status: AsyncJobStatus;
    result?: {
        designs: Array<{
            id: string;
            title?: string;
            urls: CanvaDesignLinks;
            created_at: number;
            updated_at: number;
            thumbnail?: CanvaThumbnail;
            page_count?: number;
        }>;
    };
    error?: CanvaJobError;
}
export interface CanvaExportJob {
    id: string;
    status: AsyncJobStatus;
    urls?: string[];
    error?: CanvaJobError;
}
export interface CanvaAsset {
    type: "image" | "video";
    id: string;
    name: string;
    tags: string[];
    created_at: number;
    updated_at: number;
    owner: CanvaTeamUserSummary;
    thumbnail?: CanvaThumbnail;
}
export interface CanvaAssetUploadJob {
    id: string;
    status: AsyncJobStatus;
    asset?: CanvaAsset;
    error?: CanvaJobError;
}
export interface CanvaFolder {
    id: string;
    name: string;
    created_at: number;
    updated_at: number;
    thumbnail?: CanvaThumbnail;
}
export interface CanvaFolderItem {
    type: "folder" | "design" | "image";
    folder?: CanvaFolder;
    design?: CanvaDesign;
    image?: CanvaAsset;
}
export interface CanvaBrandTemplate {
    id: string;
    title: string;
    view_url: string;
    create_url: string;
    thumbnail?: CanvaThumbnail;
    created_at: number;
    updated_at: number;
}
export interface CanvaAutofillJob {
    id: string;
    status: AsyncJobStatus;
    result?: {
        type: "create_design";
        design: CanvaDesign;
    };
    error?: CanvaJobError;
}
export interface CanvaCommentThread {
    id: string;
    design_id: string;
    thread_type: {
        type: string;
        content?: {
            plaintext: string;
            markdown?: string;
        };
        mentions?: Record<string, unknown>;
        assignee?: Record<string, unknown>;
        resolver?: Record<string, unknown>;
    };
    author?: {
        user_id?: string;
        display_name?: string;
    };
    created_at?: number;
    updated_at?: number;
}
export interface CanvaCommentReply {
    id: string;
    design_id: string;
    thread_id: string;
    content: {
        plaintext: string;
        markdown?: string;
    };
    author?: {
        user_id?: string;
        display_name?: string;
    };
    created_at?: number;
    updated_at?: number;
}
export interface CanvaTokenRecord {
    access_token: string;
    refresh_token?: string;
    token_type: string;
    expires_at: number;
    scope?: string;
    obtained_at: number;
}
export interface CanvaClientInterface {
    isAuthenticated(): Promise<boolean>;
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
    importDesignFile(filePath: string, options?: {
        title?: string;
        mimeType?: string;
    }, signal?: AbortSignal): Promise<CanvaImportJob>;
    importDesignFromUrl(url: string, title: string, mimeType?: string, signal?: AbortSignal): Promise<CanvaImportJob>;
    getImportJob(jobId: string, signal?: AbortSignal): Promise<CanvaImportJob>;
    exportDesign(designId: string, format?: "pptx" | "pdf" | "png" | "jpg" | "gif" | "mp4", options?: {
        quality?: number;
        export_quality?: "regular" | "pro";
        pages?: number[];
        width?: number;
        height?: number;
    }, signal?: AbortSignal): Promise<CanvaExportJob>;
    getExportJob(exportId: string, signal?: AbortSignal): Promise<CanvaExportJob>;
    uploadAssetFile(filePath: string, assetName: string, signal?: AbortSignal): Promise<CanvaAssetUploadJob>;
    uploadAsset(imageUrl: string, assetName: string, signal?: AbortSignal): Promise<CanvaAssetUploadJob>;
    getAssetUploadJob(jobId: string, signal?: AbortSignal): Promise<CanvaAssetUploadJob>;
    getUrlAssetUploadJob(jobId: string, signal?: AbortSignal): Promise<CanvaAssetUploadJob>;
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
}
