export declare const CANVA_MCP_TMP_TTL_SECONDS: number;
export declare const CANVA_MCP_MAX_WORKSPACE_MB: number;
/**
 * Calculates total size of files inside a directory recursively.
 */
export declare function calculateDirectorySize(dirPath: string): Promise<number>;
/**
 * Scans and removes expired session directories under os.tmpdir()/canva-mcp-pro.
 */
export declare function cleanupExpiredWorkspaces(ttlSeconds?: number): Promise<{
    cleanedDirs: number;
    reclaimedBytes: number;
}>;
/**
 * Cross-platform dynamic directory resolver with isolated per-session scoping.
 */
export declare function getArtifactDirectory(sessionId?: string): string;
export declare const DEFAULT_ARTIFACT_DIR: string;
/**
 * Render a slide from a PPTX to a real 1920x1080 PNG via LibreOffice + PyMuPDF/Poppler.
 * Never produces synthetic placeholder images.
 */
export declare function exportSlidePng(presentationPath: string, slideNumber: number, customOutputPath?: string, sessionId?: string): Promise<string>;
