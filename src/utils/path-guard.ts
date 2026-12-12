import fsSync from "fs";
import fs from "fs/promises";
import os from "os";
import path from "path";
import {
  CANVA_MCP_ALLOWED_WORKSPACES,
  CANVA_MCP_MAX_WORKSPACE_MB,
  DEFAULT_PRESENTATION_PATH,
} from "../constants.js";

function normalizeForComparison(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function getConfiguredAllowedRoots(): string[] {
  const envRaw = process.env.CANVA_MCP_ALLOWED_WORKSPACES;
  const roots =
    envRaw !== undefined
      ? envRaw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [...CANVA_MCP_ALLOWED_WORKSPACES];

  if (roots.length === 0) return [];

  // Always allow server-managed temporary artifact/preview root alongside explicit workspaces
  const tempRoot = path.join(os.tmpdir(), "canva-mcp-pro");
  return [...roots, tempRoot].map((r) => normalizeForComparison(r));
}

function isPathInsideRoot(candidate: string, root: string): boolean {
  const normCand = normalizeForComparison(candidate);
  const normRoot = normalizeForComparison(root).replace(/[\\/]+$/, "");
  if (normCand === normRoot) return true;
  const sep = process.platform === "win32" ? "\\" : "/";
  return normCand.startsWith(normRoot + sep);
}

/**
 * Resolve symlink targets safely when an ancestor exists to block symlink escapes out of allowed roots.
 */
function resolveRealPathOrParent(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  if (fsSync.existsSync(resolved)) {
    return fsSync.realpathSync(resolved);
  }
  const parent = path.dirname(resolved);
  if (fsSync.existsSync(parent)) {
    return path.join(fsSync.realpathSync(parent), path.basename(resolved));
  }
  return resolved;
}

/**
 * Verify targetPath contains no null bytes and stays within CANVA_MCP_ALLOWED_WORKSPACES when configured.
 */
export function assertPathWithinAllowedWorkspaces(targetPath: string): string {
  if (!targetPath || targetPath.includes("\0")) {
    throw new Error("SECURITY_PATH_ERROR: Path is empty or contains invalid null byte.");
  }
  const resolved = path.resolve(targetPath);
  const allowedRoots = getConfiguredAllowedRoots();
  if (allowedRoots.length === 0) {
    return resolved;
  }

  const realTarget = resolveRealPathOrParent(resolved);
  const permitted = allowedRoots.some((root) => {
    const realRoot = resolveRealPathOrParent(root);
    return isPathInsideRoot(realTarget, realRoot);
  });

  if (!permitted) {
    throw new Error(
      `SECURITY_PATH_OUTSIDE_WORKSPACE: Access denied for '${resolved}'. Allowed workspaces: ${allowedRoots.join(", ")}`
    );
  }
  return resolved;
}

/**
 * Check file size against CANVA_MCP_MAX_WORKSPACE_MB threshold before reading/writing large files.
 */
export async function assertFileSizeWithinLimit(filePath: string, maxMb?: number): Promise<void> {
  const limitMb = maxMb ?? (parseInt(process.env.CANVA_MCP_MAX_WORKSPACE_MB || String(CANVA_MCP_MAX_WORKSPACE_MB), 10) || 50);
  const maxBytes = limitMb * 1024 * 1024;
  try {
    const stat = await fs.stat(filePath);
    if (stat.size > maxBytes) {
      throw new Error(
        `RESOURCE_LIMIT_EXCEEDED: File '${path.basename(filePath)}' is ${(stat.size / (1024 * 1024)).toFixed(2)} MB (max ${limitMb} MB).`
      );
    }
  } catch (err: any) {
    if (err?.code === "ENOENT") return;
    throw err;
  }
}

/**
 * Resolve and validate a target presentation path.
 * Never falls back to hardcoded personal local paths; enforces workspace allowlist when set.
 */
export function resolvePresentationPath(inputPath?: string | null): string {
  const candidate = (inputPath ?? "").trim() || DEFAULT_PRESENTATION_PATH.trim();
  if (!candidate) {
    throw new Error(
      "VALIDATION_ERROR: 'presentation_path' is required (or configure DEFAULT_PRESENTATION_PATH environment variable)."
    );
  }
  return assertPathWithinAllowedWorkspaces(candidate);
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
