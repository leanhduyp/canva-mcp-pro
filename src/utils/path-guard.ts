import path from "path";
import { DEFAULT_PRESENTATION_PATH } from "../constants.js";

/**
 * Resolve and validate a target presentation path.
 * Never falls back to hardcoded personal local paths.
 */
export function resolvePresentationPath(inputPath?: string | null): string {
  const candidate = (inputPath ?? "").trim() || DEFAULT_PRESENTATION_PATH.trim();
  if (!candidate) {
    throw new Error(
      "VALIDATION_ERROR: 'presentation_path' is required (or configure DEFAULT_PRESENTATION_PATH environment variable)."
    );
  }
  return path.resolve(candidate);
}

/**
 * Validate that an optional presenter string is returned cleanly without personal defaults.
 */
export function resolvePresenter(inputPresenter?: string | null): string | undefined {
  const clean = (inputPresenter ?? "").trim();
  if (clean) return clean;
  const envPresenter = (process.env.DEFAULT_PRESENTER ?? "").trim();
  return envPresenter || undefined;
}
