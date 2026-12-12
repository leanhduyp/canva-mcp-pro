/**
 * Verify targetPath contains no null bytes and stays within CANVA_MCP_ALLOWED_WORKSPACES when configured.
 */
export declare function assertPathWithinAllowedWorkspaces(targetPath: string): string;
/**
 * Check file size against CANVA_MCP_MAX_WORKSPACE_MB threshold before reading/writing large files.
 */
export declare function assertFileSizeWithinLimit(filePath: string, maxMb?: number): Promise<void>;
/**
 * Resolve and validate a target presentation path.
 * Never falls back to hardcoded personal local paths; enforces workspace allowlist when set.
 */
export declare function resolvePresentationPath(inputPath?: string | null): string;
/**
 * Validate that an optional presenter string is returned cleanly without personal defaults.
 */
export declare function resolvePresenter(inputPresenter?: string | null): string | undefined;
