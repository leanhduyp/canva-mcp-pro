/**
 * Resolve and validate a target presentation path.
 * Never falls back to hardcoded personal local paths.
 */
export declare function resolvePresentationPath(inputPath?: string | null): string;
/**
 * Validate that an optional presenter string is returned cleanly without personal defaults.
 */
export declare function resolvePresenter(inputPresenter?: string | null): string | undefined;
