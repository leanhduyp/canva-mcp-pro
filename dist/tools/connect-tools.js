import * as z from "zod/v4";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { CanvaClient } from "../canva-client.js";
import { syncCanvaBrandKitPalette, getTastePalette, DEFAULT_PALETTE_ID } from "../taste/palettes.js";
import { SlideEngine } from "../engine/slide-engine.js";
import { inspectPromptInjection, sanitizeDelimiters } from "../utils/prompt-guard.js";
import { CANVA_MCP_FORCE_COMMENT_PREVIEW } from "../constants.js";
import { getArtifactDirectory } from "../utils/export-utils.js";
import { resolvePresentationPath } from "../utils/path-guard.js";
const canvaClient = new CanvaClient();
const slideEngine = new SlideEngine();
async function sha256IfExists(filePath) {
    try {
        const buf = await fs.readFile(filePath);
        return crypto.createHash("sha256").update(buf).digest("hex");
    }
    catch {
        return null;
    }
}
export function registerConnectTools(server) {
    // Tool 1: canva_get_design_info
    server.registerTool("canva_get_design_info", {
        title: "Get Canva Design Details",
        description: "Lấy thông tin chi tiết một thiết kế trên Canva qua Design ID.",
        inputSchema: z.object({
            design_id: z.string().describe("ID của thiết kế Canva"),
        }),
        annotations: {
            readOnlyHint: true,
            openWorldHint: true,
        },
    }, async (args, ctx) => {
        try {
            const result = await canvaClient.getDesign(args.design_id, ctx?.mcpReq?.signal);
            return {
                content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error fetching Canva design: ${err.message}` }],
            };
        }
    });
    // Tool 2: canva_list_workspace_designs
    server.registerTool("canva_list_workspace_designs", {
        title: "List Canva Designs in Workspace",
        description: "Truy vấn danh sách các thiết kế trong không gian làm việc Canva của người dùng.",
        inputSchema: z.object({
            query: z.string().optional().describe("Từ khóa tìm kiếm thiết kế"),
        }),
        annotations: {
            readOnlyHint: true,
            openWorldHint: true,
        },
    }, async (args, ctx) => {
        try {
            const result = await canvaClient.listDesigns(args.query, ctx?.mcpReq?.signal);
            return {
                content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error listing Canva designs: ${err.message}` }],
            };
        }
    });
    // Tool 3: canva_export_presentation_deck
    server.registerTool("canva_export_presentation_deck", {
        title: "Export Canva Presentation",
        description: "Kết xuất thiết kế Canva ra định dạng PPTX, PDF, PNG hoặc JPG.",
        inputSchema: z.object({
            design_id: z.string().describe("ID của thiết kế Canva cần xuất"),
            format: z.enum(["pptx", "pdf", "png", "jpg"]).default("pptx"),
        }),
        annotations: {
            readOnlyHint: false,
            openWorldHint: true,
        },
    }, async (args, ctx) => {
        try {
            const result = await canvaClient.exportDesign(args.design_id, args.format, ctx?.mcpReq?.signal);
            return {
                content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error exporting Canva design: ${err.message}` }],
            };
        }
    });
    // Tool 4: canva_sync_to_cloud
    server.registerTool("canva_sync_to_cloud", {
        title: "Sync Presentation Deck to Canva Cloud",
        description: "Kiểm tra thông tin thiết kế Canva Cloud (sẽ được nâng cấp import thực tế trong Phase 2).",
        inputSchema: z.object({
            design_id: z.string().describe("ID thiết kế Canva Cloud"),
            presentation_path: z.string().optional().describe("Đường dẫn tệp .pptx cục bộ"),
        }),
        annotations: {
            readOnlyHint: true,
            openWorldHint: true,
        },
    }, async (args, ctx) => {
        try {
            const design = await canvaClient.getDesign(args.design_id, ctx?.mcpReq?.signal);
            const editUrl = design.urls?.edit_url || `https://www.canva.com/d/${args.design_id}`;
            const viewUrl = design.urls?.view_url || editUrl;
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            status: "READ_METADATA_ONLY",
                            designId: args.design_id,
                            title: design.title ?? null,
                            pageCount: design.page_count ?? null,
                            cloudUrls: { editUrl, viewUrl },
                        }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error checking Canva Cloud design: ${err.message}` }],
            };
        }
    });
    // Tool 5: canva_upload_asset
    server.registerTool("canva_upload_asset", {
        title: "Upload Asset to Canva",
        description: "Tải hình ảnh từ URL lên Canva Connect API.",
        inputSchema: z.object({
            imageUrl: z.string().url(),
            assetName: z.string().default("canva_asset"),
        }),
        annotations: {
            readOnlyHint: false,
            openWorldHint: true,
        },
    }, async (args, ctx) => {
        try {
            const result = await canvaClient.uploadAsset(args.imageUrl, args.assetName, ctx?.mcpReq?.signal);
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({ status: "SUCCESS", asset: result }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error uploading asset: ${err.message}` }],
            };
        }
    });
    // Tool 6: canva_sync_brand_kit
    server.registerTool("canva_sync_brand_kit", {
        title: "Sync Brand Colors to Taste Palettes",
        description: "Đồng bộ bảng màu thương hiệu vào Taste Palettes.",
        inputSchema: z.object({
            brandKitId: z.string().optional(),
        }),
        annotations: {
            readOnlyHint: false,
            openWorldHint: true,
        },
    }, async (args, ctx) => {
        try {
            let kitData;
            if (args.brandKitId) {
                const res = await canvaClient.getBrandKit(args.brandKitId, ctx?.mcpReq?.signal);
                kitData = res.brand_kit || res;
            }
            else {
                const kits = await canvaClient.getBrandKits(ctx?.mcpReq?.signal);
                kitData = kits.brand_kits?.[0] || kits;
            }
            const synced = syncCanvaBrandKitPalette(kitData);
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({ status: "SUCCESS", brandKit: synced }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error syncing brand kit: ${err.message}` }],
            };
        }
    });
    // Tool 7: canva_read_design_comments
    server.registerTool("canva_read_design_comments", {
        title: "Read Design Comments from Canva Cloud",
        description: "Truy vấn bình luận / thread trên Canva Cloud.",
        inputSchema: z.object({
            design_id: z.string().describe("ID thiết kế Canva Cloud"),
            status: z.enum(["all", "open", "resolved"]).default("all"),
        }),
        annotations: {
            readOnlyHint: true,
            openWorldHint: true,
        },
    }, async (args, ctx) => {
        try {
            const res = await canvaClient.getDesignComments(args.design_id, ctx?.mcpReq?.signal);
            const allItems = res.items || [];
            const items = args.status === "all" ? allItems : allItems.filter((i) => i.status === args.status);
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            status: "SUCCESS",
                            designId: args.design_id,
                            filter: args.status,
                            totalComments: allItems.length,
                            returnedComments: items.length,
                            comments: items,
                        }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error reading design comments: ${err.message}` }],
            };
        }
    });
    // Tool 8: canva_auto_fix_from_comment
    server.registerTool("canva_auto_fix_from_comment", {
        title: "Preview or Apply Slide Adjustment from Review Comment",
        description: "Phân tích bình luận đóng góp và tạo kế hoạch / bản xem trước chỉnh sửa an toàn. Khi preview_mode=true (mặc định khi bật CANVA_MCP_FORCE_COMMENT_PREVIEW), không sửa file gốc và không ghi lên Canva.",
        inputSchema: z.object({
            comment_text: z.string().optional().describe("Nội dung nhận xét / góp ý"),
            comment_id: z.string().optional().describe("ID bình luận trên Canva (tùy chọn)"),
            design_id: z.string().optional().describe("ID thiết kế Canva Cloud (tùy chọn)"),
            presentation_path: z
                .string()
                .optional()
                .describe("Đường dẫn tệp .pptx mục tiêu (bắt buộc nếu không đặt DEFAULT_PRESENTATION_PATH)"),
            slide_number: z.number().int().min(1).default(1).describe("Vị trí slide mục tiêu (tính từ 1)"),
            export_thumbnail: z.boolean().default(false).describe("Xuất ảnh PNG xem trước"),
            preview_mode: z
                .boolean()
                .default(false)
                .describe("Chế độ xem trước: Không sửa file gốc và không gửi bình luận lên Canva"),
            confirm_apply: z
                .boolean()
                .default(false)
                .describe("Xác nhận tường minh áp dụng thay đổi vào file gốc khi preview_mode=false"),
        }),
        annotations: {
            readOnlyHint: false,
            openWorldHint: true,
        },
    }, async (args, ctx) => {
        try {
            const originalPath = resolvePresentationPath(args.presentation_path);
            let feedback = (args.comment_text || "").trim();
            let targetSlide = args.slide_number;
            let threadId;
            if (args.comment_id) {
                if (!args.design_id) {
                    throw new Error("VALIDATION_ERROR: 'design_id' is required when fetching by 'comment_id'.");
                }
                const res = await canvaClient.getDesignComments(args.design_id, ctx?.mcpReq?.signal);
                const found = (res.items || []).find((c) => c.id === args.comment_id);
                if (!found) {
                    throw new Error(`COMMENT_NOT_FOUND: Comment '${args.comment_id}' not found on design '${args.design_id}'.`);
                }
                feedback = found.message;
                threadId = found.thread_id;
                if (found.slide_reference)
                    targetSlide = found.slide_reference;
            }
            if (!feedback) {
                throw new Error("VALIDATION_ERROR: Provide 'comment_text' or valid 'comment_id'.");
            }
            // Prompt Injection Scan (comments are untrusted external input)
            const injectionScan = inspectPromptInjection(feedback);
            if (!injectionScan.isSafe) {
                return {
                    isError: true,
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify({
                                status: "SECURITY_BLOCKED",
                                errorCode: "PROMPT_INJECTION_DETECTED",
                                violations: injectionScan.detectedViolations,
                                sanitizedComment: sanitizeDelimiters(feedback),
                            }, null, 2),
                        },
                    ],
                };
            }
            const forcePreview = process.env.CANVA_MCP_FORCE_COMMENT_PREVIEW !== "false" && CANVA_MCP_FORCE_COMMENT_PREVIEW;
            const effectivePreviewMode = Boolean(args.preview_mode) || (forcePreview && !args.confirm_apply);
            // Derive concrete declarative adjustments strictly from explicit comment keywords (no fabricated clinical/ML metrics)
            const lowFeedback = feedback.toLowerCase();
            let requestedPaletteId;
            if (lowFeedback.includes("cool-white-slate") || lowFeedback.includes("cool") || lowFeedback.includes("slate")) {
                requestedPaletteId = "cool-white-slate";
            }
            else if (lowFeedback.includes("white-link-blue") || lowFeedback.includes("blue")) {
                requestedPaletteId = "white-link-blue";
            }
            else if (lowFeedback.includes("warm-white-amber") || lowFeedback.includes("warm")) {
                requestedPaletteId = "warm-white-amber";
            }
            else if (lowFeedback.includes("corporate-navy") || lowFeedback.includes("navy")) {
                requestedPaletteId = "corporate-navy";
            }
            const fontMatch = feedback.match(/(\d{2})\s*pt/i);
            const requestedFontSize = fontMatch ? Math.max(12, Math.min(72, parseInt(fontMatch[1], 10))) : undefined;
            const plannedOps = [];
            const plannedSummary = [];
            if (requestedPaletteId) {
                const pal = getTastePalette(requestedPaletteId);
                plannedOps.push({ action: "set_palette", params: { palette: pal, applyToBackground: true } });
                plannedSummary.push(`Apply palette '${pal.id}' (${pal.name}) to slide ${targetSlide} background`);
            }
            if (requestedFontSize !== undefined) {
                plannedOps.push({
                    action: "set_font",
                    params: { fontSize: requestedFontSize, applyToSlide: true },
                });
                plannedSummary.push(`Update text font size on slide ${targetSlide} to ${requestedFontSize}pt`);
            }
            const palette = getTastePalette(requestedPaletteId ?? DEFAULT_PALETTE_ID);
            const originalShaBefore = await sha256IfExists(originalPath);
            if (effectivePreviewMode) {
                // True Preview Mode: NEVER touch original file, NEVER call Canva write APIs
                const previewDir = getArtifactDirectory(`comment_preview_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
                await fs.mkdir(previewDir, { recursive: true, mode: 0o700 });
                const previewPath = path.join(previewDir, path.basename(originalPath) || "preview.pptx");
                let previewApplied = false;
                if (originalShaBefore !== null) {
                    await fs.copyFile(originalPath, previewPath);
                    if (plannedOps.length > 0) {
                        await slideEngine.executeDeclarativeOps({
                            presentationPath: previewPath,
                            slideNumber: targetSlide,
                            operations: plannedOps,
                            palette,
                            backup: false,
                        });
                        previewApplied = true;
                    }
                }
                let thumbnailInfo = null;
                if (args.export_thumbnail && originalShaBefore !== null) {
                    const thumbPath = await slideEngine.exportThumbnail(previewPath, targetSlide);
                    const fileUri = `file:///${thumbPath.replace(/\\/g, "/")}`;
                    thumbnailInfo = {
                        localPath: thumbPath,
                        fileUri,
                        markdownPreview: `![Preview Slide ${targetSlide}](${fileUri})`,
                    };
                }
                const originalShaAfter = await sha256IfExists(originalPath);
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify({
                                status: "PREVIEW_ONLY",
                                previewOnly: true,
                                originalModified: originalShaBefore !== originalShaAfter,
                                originalSha256Before: originalShaBefore,
                                originalSha256After: originalShaAfter,
                                presentationPath: originalPath,
                                previewPptxPath: originalShaBefore !== null ? previewPath : null,
                                targetSlideNumber: targetSlide,
                                sanitizedFeedback: sanitizeDelimiters(feedback),
                                plannedOperations: plannedSummary,
                                previewApplied,
                                canvaWriteExecuted: false,
                                confirmationRequired: "To apply changes to the original file, re-run with preview_mode=false and confirm_apply=true (or set CANVA_MCP_FORCE_COMMENT_PREVIEW=false).",
                                thumbnail: thumbnailInfo,
                            }, null, 2),
                        },
                    ],
                };
            }
            // Apply Mode (requires explicit non-preview confirmation and concrete operations)
            if (originalShaBefore === null) {
                throw new Error(`FILE_NOT_FOUND: Presentation file '${originalPath}' does not exist.`);
            }
            if (plannedOps.length === 0) {
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify({
                                status: "MANUAL_REVIEW_REQUIRED",
                                message: "No deterministic palette or font directive could be extracted without inventing content; original file was not modified.",
                                sanitizedFeedback: sanitizeDelimiters(feedback),
                                originalModified: false,
                            }, null, 2),
                        },
                    ],
                };
            }
            const execRes = await slideEngine.executeDeclarativeOps({
                presentationPath: originalPath,
                slideNumber: targetSlide,
                operations: plannedOps,
                palette,
                backup: true,
            });
            let thumbnailInfo = null;
            if (args.export_thumbnail) {
                const thumbPath = await slideEngine.exportThumbnail(originalPath, targetSlide);
                const fileUri = `file:///${thumbPath.replace(/\\/g, "/")}`;
                thumbnailInfo = {
                    localPath: thumbPath,
                    fileUri,
                    markdownPreview: `![Slide ${targetSlide}](${fileUri})`,
                };
            }
            let replyResult = null;
            if (args.design_id && process.env.CANVA_ACCESS_TOKEN) {
                try {
                    replyResult = await canvaClient.createDesignComment(args.design_id, `Applied requested layout update to slide ${targetSlide}: ${plannedSummary.join("; ")}.`, threadId, ctx?.mcpReq?.signal);
                }
                catch (e) {
                    replyResult = { error: e.message };
                }
            }
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            status: "SUCCESS",
                            previewOnly: false,
                            presentationPath: originalPath,
                            targetSlideNumber: targetSlide,
                            appliedActions: plannedSummary,
                            sha256: execRes.sha256,
                            backup: execRes.backup,
                            replyResult,
                            thumbnail: thumbnailInfo,
                        }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error in auto-fix from comment: ${err.message || String(err)}` }],
            };
        }
    });
}
//# sourceMappingURL=connect-tools.js.map