import fs from "fs/promises";
import fsSync from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";
import { runPythonEngine } from "../engine/python-runner.js";
const SESSION_FALLBACK_ID = crypto.randomUUID().slice(0, 12);
export const CANVA_MCP_TMP_TTL_SECONDS = parseInt(process.env.CANVA_MCP_TMP_TTL_SECONDS || "900", 10);
export const CANVA_MCP_MAX_WORKSPACE_MB = parseInt(process.env.CANVA_MCP_MAX_WORKSPACE_MB || "50", 10);
/**
 * Calculates total size of files inside a directory recursively.
 */
export async function calculateDirectorySize(dirPath) {
    if (!fsSync.existsSync(dirPath))
        return 0;
    let totalBytes = 0;
    try {
        const entries = await fs.readdir(dirPath, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = path.join(dirPath, entry.name);
            if (entry.isDirectory()) {
                totalBytes += await calculateDirectorySize(fullPath);
            }
            else if (entry.isFile()) {
                const stat = await fs.stat(fullPath);
                totalBytes += stat.size;
            }
        }
    }
    catch {
        // Ignore transient concurrent cleanup removals.
    }
    return totalBytes;
}
/**
 * Scans and removes expired session directories under os.tmpdir()/canva-mcp-pro.
 */
export async function cleanupExpiredWorkspaces(ttlSeconds = CANVA_MCP_TMP_TTL_SECONDS) {
    const baseTmp = path.join(os.tmpdir(), "canva-mcp-pro");
    if (!fsSync.existsSync(baseTmp)) {
        return { cleanedDirs: 0, reclaimedBytes: 0 };
    }
    const now = Date.now();
    const maxAgeMs = ttlSeconds * 1000;
    let cleanedDirs = 0;
    let reclaimedBytes = 0;
    try {
        const items = await fs.readdir(baseTmp, { withFileTypes: true });
        for (const item of items) {
            if (item.isDirectory() &&
                (item.name.startsWith("session_") || item.name.startsWith("artifacts_") || item.name.startsWith("preview_"))) {
                const dirPath = path.join(baseTmp, item.name);
                const stat = await fs.stat(dirPath);
                if (now - stat.mtimeMs > maxAgeMs) {
                    const dirSize = await calculateDirectorySize(dirPath);
                    await fs.rm(dirPath, { recursive: true, force: true });
                    cleanedDirs++;
                    reclaimedBytes += dirSize;
                }
            }
        }
    }
    catch (err) {
        console.warn("Background workspace cleanup notice:", err.message);
    }
    return { cleanedDirs, reclaimedBytes };
}
/**
 * Cross-platform dynamic directory resolver with isolated per-session scoping.
 */
export function getArtifactDirectory(sessionId) {
    if (sessionId) {
        const safeSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, "_");
        return path.join(os.tmpdir(), "canva-mcp-pro", `session_${safeSession}`);
    }
    if (process.env.MCP_OUTPUT_DIR) {
        return path.resolve(process.env.MCP_OUTPUT_DIR);
    }
    return path.join(os.tmpdir(), "canva-mcp-pro", `session_${SESSION_FALLBACK_ID}`);
}
export const DEFAULT_ARTIFACT_DIR = getArtifactDirectory();
/**
 * Render a slide from a PPTX to a real 1920x1080 PNG via LibreOffice + PyMuPDF/Poppler.
 * Never produces synthetic placeholder images.
 */
export async function exportSlidePng(presentationPath, slideNumber, customOutputPath, sessionId) {
    cleanupExpiredWorkspaces().catch(() => { });
    const resolvedPptx = path.resolve(presentationPath);
    await fs.access(resolvedPptx);
    const targetDir = customOutputPath
        ? path.dirname(path.resolve(customOutputPath))
        : getArtifactDirectory(sessionId);
    await fs.mkdir(targetDir, { recursive: true, mode: 0o700 });
    const currentSize = await calculateDirectorySize(targetDir);
    const maxBytes = CANVA_MCP_MAX_WORKSPACE_MB * 1024 * 1024;
    if (currentSize > maxBytes) {
        throw new Error(`DISK_QUOTA_EXCEEDED: Workspace directory (${(currentSize / (1024 * 1024)).toFixed(1)} MB) exceeds ${CANVA_MCP_MAX_WORKSPACE_MB} MB limit.`);
    }
    const finalOutputPath = customOutputPath
        ? path.resolve(customOutputPath)
        : path.join(targetDir, `slide_${slideNumber}_preview.png`);
    const res = await runPythonEngine("render_slide", {
        presentationPath: resolvedPptx,
        slideNumber,
        outputPath: finalOutputPath,
        width: 1920,
        height: 1080,
    });
    await fs.access(res.outputPath);
    return res.outputPath;
}
//# sourceMappingURL=export-utils.js.map