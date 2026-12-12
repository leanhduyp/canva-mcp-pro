import * as z from "zod/v4";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { SlideEngine } from "../engine/slide-engine.js";
import { CANVA_MCP_EXECUTION_MODE } from "../constants.js";
import { getTastePalette, DEFAULT_PALETTE_ID, validateSlideCopy, } from "../taste/index.js";
import { parseCsvTable, formatScalarValue } from "../utils/csv-parser.js";
import { getArtifactDirectory } from "../utils/export-utils.js";
import { assertFileSizeWithinLimit, resolvePresentationPath, resolvePresenter } from "../utils/path-guard.js";
const execFileAsync = promisify(execFile);
const slideEngine = new SlideEngine();
const DECLARATIVE_ACTIONS = [
    "add_textbox",
    "add_shape",
    "add_card",
    "add_metric",
    "add_chart",
    "add_table",
    "add_image",
    "add_connector",
    "set_palette",
    "set_font",
    "move_element",
    "resize_element",
    "update_text",
    "delete_element",
];
async function sha256IfExists(filePath) {
    try {
        const buf = await fs.readFile(filePath);
        return crypto.createHash("sha256").update(buf).digest("hex");
    }
    catch {
        return null;
    }
}
async function preparePreviewCopy(originalPath) {
    const baseTmp = getArtifactDirectory(`preview_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    await fs.mkdir(baseTmp, { recursive: true, mode: 0o700 });
    const previewPath = path.join(baseTmp, path.basename(originalPath) || "preview.pptx");
    try {
        await fs.copyFile(originalPath, previewPath);
    }
    catch {
        // Original may not exist yet for a new presentation preview; previewPath will be created cleanly in temp.
    }
    return { previewPath, cleanupDir: baseTmp };
}
export function registerVisualTools(server) {
    // Tool 1: canva_add_kpi_dashboard
    server.registerTool("canva_add_kpi_dashboard", {
        title: "Add KPI Metric Dashboard Slide",
        description: "Tạo hoặc cập nhật một slide Dashboard chỉ số KPI (2–4 thẻ số liệu lớn kèm hộp phân tích tùy chọn) vào tệp .pptx.",
        inputSchema: z.object({
            presentation_path: z
                .string()
                .optional()
                .describe("Đường dẫn tệp .pptx bài thuyết trình (hoặc cấu hình DEFAULT_PRESENTATION_PATH)"),
            slide_number: z.number().int().min(1).default(1).describe("Vị trí slide (tính từ 1)"),
            title: z.string().describe("Tiêu đề slide"),
            subtitle_context: z.string().optional().describe("Dòng tóm tắt bối cảnh"),
            presenter: z.string().optional().describe("Tên người trình bày (tùy chọn, không tự chèn mặc định)"),
            palette_id: z.string().default(DEFAULT_PALETTE_ID).describe("ID bảng màu"),
            kpi_metrics: z
                .array(z.object({
                label: z.string().describe("Nhãn chỉ số"),
                value: z.union([z.string(), z.number()]).describe("Giá trị số liệu (giữ nguyên 0 và số âm)"),
                subtext: z.string().default("").describe("Diễn giải ngắn dưới số liệu"),
                status: z.enum(["normal", "success", "warning", "danger"]).default("normal"),
            }))
                .min(2)
                .max(4)
                .describe("Danh sách từ 2 đến 4 chỉ số KPI"),
            diagnostic_boxes: z
                .array(z.object({
                title: z.string(),
                body: z.string(),
                type: z.enum(["warning", "solution", "insight", "methodology"]).default("insight"),
            }))
                .max(2)
                .optional()
                .describe("Tối đa 2 hộp phân tích bổ sung (chỉ hiển thị khi người dùng cung cấp)"),
            bottom_takeaway: z.string().optional().describe("Kết luận cuối slide (tùy chọn)"),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
        },
    }, async (args) => {
        let runErrored = false;
        try {
            const targetPath = resolvePresentationPath(args.presentation_path);
            const presenter = resolvePresenter(args.presenter);
            const palette = getTastePalette(args.palette_id);
            await slideEngine.buildKpiDashboard({
                presentationPath: targetPath,
                slideNumber: args.slide_number,
                title: args.title,
                subtitleContext: args.subtitle_context,
                presenter,
                palette,
                kpiMetrics: args.kpi_metrics.map((m) => ({
                    label: m.label,
                    value: m.value,
                    subtext: m.subtext,
                    status: m.status,
                })),
                diagnosticBoxes: args.diagnostic_boxes,
                bottomTakeaway: args.bottom_takeaway,
            });
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            status: "SUCCESS",
                            presentationPath: targetPath,
                            slideNumber: args.slide_number,
                            layoutType: "kpi_dashboard",
                            metricsCount: args.kpi_metrics.length,
                        }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error building KPI Dashboard: ${err.message || String(err)}` }],
            };
        }
    });
    // Tool 2: canva_add_card_comparison
    server.registerTool("canva_add_card_comparison", {
        title: "Add Card Comparison Matrix Slide",
        description: "Tạo slide so sánh đa kịch bản (2–5 cột thẻ) có thể làm nổi bật thẻ tối ưu và kết luận tùy chọn.",
        inputSchema: z.object({
            presentation_path: z.string().optional().describe("Đường dẫn tệp .pptx"),
            slide_number: z.number().int().min(1).default(1).describe("Vị trí slide"),
            title: z.string().describe("Tiêu đề slide"),
            subtitle_context: z.string().optional(),
            presenter: z.string().optional(),
            palette_id: z.string().default(DEFAULT_PALETTE_ID),
            columns: z
                .array(z.object({
                badge: z.string(),
                is_hero: z.boolean().default(false),
                param_label: z.string().optional(),
                param_val: z.union([z.string(), z.number()]).optional(),
                score_label: z.string().optional(),
                val_score: z.union([z.string(), z.number()]).optional(),
                struct: z.string().optional(),
                impact: z.string().optional(),
                desc: z.string().optional(),
            }))
                .min(2)
                .max(5),
            bottom_takeaway: z.string().optional(),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
        },
    }, async (args) => {
        let runErrored = false;
        try {
            const targetPath = resolvePresentationPath(args.presentation_path);
            const presenter = resolvePresenter(args.presenter);
            const palette = getTastePalette(args.palette_id);
            await slideEngine.buildComparisonMatrix({
                presentationPath: targetPath,
                slideNumber: args.slide_number,
                title: args.title,
                subtitleContext: args.subtitle_context,
                presenter,
                palette,
                columns: args.columns.map((c) => ({
                    badge: c.badge,
                    isHero: c.is_hero,
                    paramLabel: c.param_label,
                    paramVal: c.param_val,
                    scoreLabel: c.score_label,
                    valScore: c.val_score,
                    struct: c.struct,
                    impact: c.impact,
                    desc: c.desc,
                })),
                bottomTakeaway: args.bottom_takeaway,
            });
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            status: "SUCCESS",
                            presentationPath: targetPath,
                            slideNumber: args.slide_number,
                            layoutType: "card_comparison",
                            columnsCount: args.columns.length,
                        }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error building Card Comparison: ${err.message || String(err)}` }],
            };
        }
    });
    // Tool 3: canva_add_split_architecture
    server.registerTool("canva_add_split_architecture", {
        title: "Add Split Architecture 2-Panel Slide",
        description: "Tạo slide so sánh hoặc trình bày kiến trúc 2 cột song song kèm banner kết luận tùy chọn.",
        inputSchema: z.object({
            presentation_path: z.string().optional().describe("Đường dẫn tệp .pptx"),
            slide_number: z.number().int().min(1).default(1).describe("Vị trí slide"),
            title: z.string().describe("Tiêu đề slide"),
            subtitle_context: z.string().optional(),
            presenter: z.string().optional(),
            palette_id: z.string().default(DEFAULT_PALETTE_ID),
            left_panel: z.object({
                header: z.string(),
                points: z.array(z.object({ title: z.string(), desc: z.string() })).min(1),
            }),
            right_panel: z.object({
                header: z.string(),
                points: z.array(z.object({ title: z.string(), desc: z.string() })).min(1),
            }),
            bottom_banner: z
                .object({
                prefix: z.string().optional(),
                content: z.string(),
            })
                .optional(),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
        },
    }, async (args) => {
        let runErrored = false;
        try {
            const targetPath = resolvePresentationPath(args.presentation_path);
            const presenter = resolvePresenter(args.presenter);
            const palette = getTastePalette(args.palette_id);
            await slideEngine.buildSplitArchitecture({
                presentationPath: targetPath,
                slideNumber: args.slide_number,
                title: args.title,
                subtitleContext: args.subtitle_context,
                presenter,
                palette,
                leftPanel: args.left_panel,
                rightPanel: args.right_panel,
                bottomBanner: args.bottom_banner,
            });
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            status: "SUCCESS",
                            presentationPath: targetPath,
                            slideNumber: args.slide_number,
                            layoutType: "split_architecture",
                        }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error building Split Architecture: ${err.message || String(err)}` }],
            };
        }
    });
    // Tool 4: canva_generate_deck_from_data
    server.registerTool("canva_generate_deck_from_data", {
        title: "Generate Presentation Deck from Data",
        description: "Đọc dữ liệu CSV, JSON, XLSX, Parquet, Markdown hoặc JSON thống kê (read-only, bảo toàn số 0/số âm/null và đơn vị đo) để sinh slide đơn hoặc bộ thuyết trình Khoa học Dữ liệu nhiều slide (EDA, phân phối, tương quan, hồi quy OLS, Confusion Matrix, ROC/PR curve khi đủ dữ liệu, Feature Importance, Model Comparison).",
        inputSchema: z.object({
            data_source: z
                .string()
                .describe("Đường dẫn tệp CSV/JSON/XLSX/Parquet/Markdown trên đĩa, hoặc chuỗi dữ liệu JSON/CSV/Markdown"),
            presentation_path: z
                .string()
                .optional()
                .describe("Đường dẫn tệp .pptx đích (bắt buộc nếu không đặt DEFAULT_PRESENTATION_PATH)"),
            design_id: z.string().optional().describe("ID thiết kế Canva Cloud (tùy chọn)"),
            slide_number: z.number().int().min(1).default(1).describe("Vị trí slide cần tạo (mặc định 1)"),
            title: z.string().optional().describe("Tiêu đề slide / bộ slide"),
            subtitle_context: z.string().optional(),
            presenter: z.string().optional().describe("Tên người trình bày (tùy chọn)"),
            palette_id: z.string().default(DEFAULT_PALETTE_ID),
            layout_preference: z
                .enum(["auto", "data_science_deck", "kpi_dashboard", "swot_matrix", "card_comparison", "process_timeline"])
                .default("auto"),
            multi_slide: z.boolean().optional().describe("Bật chế độ sinh bộ thuyết trình nhiều slide từ dữ liệu"),
            source_format: z.enum(["auto", "csv", "json", "xlsx", "parquet", "markdown"]).default("auto"),
            sheet_name: z.union([z.string(), z.number().int()]).optional().describe("Tên hoặc chỉ số sheet cho tệp Excel (.xlsx)"),
            locale: z.enum(["en", "vi"]).default("en").describe("Định dạng số thập phân ('vi' dùng dấu phẩy thập phân)"),
            source_label: z.string().optional().describe("Nhãn nguồn dữ liệu hiển thị trên slide"),
            units: z.record(z.string(), z.string()).optional().describe("Đơn vị đo theo tên cột (vd: { price: 'VND', age: 'years' })"),
            analyses: z.array(z.string()).optional().describe("Danh sách phân tích cần tạo (tùy chọn)"),
            target_column: z.string().optional(),
            prediction_column: z.string().optional(),
            score_column: z.string().optional(),
            date_column: z.string().optional(),
            x_column: z.string().optional(),
            y_column: z.string().optional(),
            max_slides: z.number().int().min(1).max(60).optional(),
            bottom_takeaway: z.string().optional(),
            export_thumbnail: z.boolean().default(false),
            preview_mode: z.boolean().default(false).describe("Chế độ xem trước không sửa file gốc"),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
        },
    }, async (args) => {
        let previewCleanup = null;
        let runErrored = false;
        try {
            const originalPath = resolvePresentationPath(args.presentation_path);
            await assertFileSizeWithinLimit(originalPath);
            const presenter = resolvePresenter(args.presenter);
            let rawInput = args.data_source.trim();
            let isFile = false;
            let resolvedSrcPath = "";
            let ext = "";
            let runErrored = false;
            try {
                const candidate = path.resolve(rawInput);
                const stat = await fs.stat(candidate);
                if (stat.isFile()) {
                    isFile = true;
                    resolvedSrcPath = candidate;
                    ext = path.extname(candidate).toLowerCase();
                }
            }
            catch {
                // Inline raw data string
            }
            const palette = getTastePalette(args.palette_id);
            const originalShaBefore = await sha256IfExists(originalPath);
            let writeTarget = originalPath;
            if (args.preview_mode) {
                const prep = await preparePreviewCopy(originalPath);
                writeTarget = prep.previewPath;
                previewCleanup = prep.cleanupDir;
            }
            let isDataScienceDeck = args.multi_slide === true ||
                args.layout_preference === "data_science_deck" ||
                ext === ".xlsx" ||
                ext === ".parquet" ||
                ext === ".md" ||
                ext === ".markdown" ||
                args.source_format === "xlsx" ||
                args.source_format === "parquet" ||
                args.source_format === "markdown";
            let rawContent = rawInput;
            if (!isDataScienceDeck && isFile) {
                rawContent = await fs.readFile(resolvedSrcPath, "utf-8");
            }
            if (!isDataScienceDeck && args.layout_preference === "auto") {
                const trimmed = rawContent.trim();
                if (trimmed.startsWith("|") && trimmed.includes("\n|")) {
                    isDataScienceDeck = true;
                }
                else if (trimmed.startsWith("{")) {
                    let runErrored = false;
                    try {
                        const obj = JSON.parse(trimmed);
                        if (obj && (obj.models || obj.features || obj.classificationReport || obj.trainingHistory || obj.records || obj.yTrue || obj.y_true || obj.confusionMatrix)) {
                            isDataScienceDeck = true;
                        }
                    }
                    catch {
                        // fallback
                    }
                }
                else if (!trimmed.startsWith("[")) {
                    const csvProbe = parseCsvTable(trimmed);
                    if (csvProbe.headers.length >= 3 && csvProbe.rows.length >= 5) {
                        isDataScienceDeck = true;
                    }
                }
            }
            if (isDataScienceDeck) {
                const chartDir = getArtifactDirectory(`ds_charts_${Date.now()}`);
                const dsResult = await slideEngine.generateDataScienceDeck({
                    presentationPath: writeTarget,
                    dataSource: isFile ? resolvedSrcPath : rawContent,
                    sourceFormat: args.source_format,
                    sheetName: args.sheet_name,
                    locale: args.locale,
                    sourceLabel: args.source_label,
                    units: args.units,
                    analyses: args.analyses,
                    targetColumn: args.target_column,
                    predictionColumn: args.prediction_column,
                    scoreColumn: args.score_column,
                    dateColumn: args.date_column,
                    xColumn: args.x_column,
                    yColumn: args.y_column,
                    title: args.title,
                    subtitleContext: args.subtitle_context,
                    presenter,
                    palette,
                    maxSlides: args.max_slides,
                    chartDir,
                });
                const originalShaAfter = await sha256IfExists(originalPath);
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify({
                                status: args.preview_mode ? "PREVIEW_ONLY" : "SUCCESS",
                                previewOnly: args.preview_mode,
                                originalModified: args.preview_mode ? false : originalShaBefore !== originalShaAfter,
                                originalSha256Before: originalShaBefore,
                                originalSha256After: originalShaAfter,
                                presentationPath: originalPath,
                                outputPath: writeTarget,
                                selectedLayout: "data_science_deck",
                                plannedSlideCount: dsResult.plannedSlideCount,
                                datascience: dsResult.datascience,
                                warnings: dsResult.warnings,
                                audit: dsResult.audit,
                            }, null, 2),
                        },
                    ],
                };
            }
            const parsed = parseInputData(rawContent, args.layout_preference === "data_science_deck" ? "auto" : args.layout_preference, args.title, args.subtitle_context, args.bottom_takeaway);
            const textBank = [parsed.title];
            if (parsed.subtitleContext)
                textBank.push(parsed.subtitleContext);
            if (parsed.bottomTakeaway)
                textBank.push(parsed.bottomTakeaway);
            if (parsed.layout === "kpi_dashboard" && parsed.kpiMetrics) {
                for (const m of parsed.kpiMetrics) {
                    textBank.push(m.label, String(m.value), m.subtext);
                }
                if (parsed.diagnosticBoxes) {
                    for (const d of parsed.diagnosticBoxes)
                        textBank.push(d.title, d.body);
                }
                await slideEngine.buildKpiDashboard({
                    presentationPath: writeTarget,
                    slideNumber: args.slide_number,
                    title: parsed.title,
                    subtitleContext: parsed.subtitleContext,
                    presenter,
                    palette,
                    kpiMetrics: parsed.kpiMetrics,
                    diagnosticBoxes: parsed.diagnosticBoxes,
                    bottomTakeaway: parsed.bottomTakeaway,
                });
            }
            else if (parsed.layout === "swot_matrix" && parsed.swotData) {
                const sw = parsed.swotData;
                textBank.push(...sw.strengths, ...sw.weaknesses, ...sw.opportunities, ...sw.threats);
                await slideEngine.buildSwotMatrix({
                    presentationPath: writeTarget,
                    slideNumber: args.slide_number,
                    title: parsed.title,
                    subtitleContext: parsed.subtitleContext,
                    presenter,
                    palette,
                    strengths: sw.strengths,
                    weaknesses: sw.weaknesses,
                    opportunities: sw.opportunities,
                    threats: sw.threats,
                    bottomTakeaway: parsed.bottomTakeaway,
                });
            }
            else if (parsed.layout === "card_comparison" && parsed.columns) {
                for (const c of parsed.columns) {
                    textBank.push(c.badge, String(c.paramVal ?? ""), String(c.valScore ?? ""), c.struct ?? "", c.impact ?? "", c.desc ?? "");
                }
                await slideEngine.buildComparisonMatrix({
                    presentationPath: writeTarget,
                    slideNumber: args.slide_number,
                    title: parsed.title,
                    subtitleContext: parsed.subtitleContext,
                    presenter,
                    palette,
                    columns: parsed.columns,
                    bottomTakeaway: parsed.bottomTakeaway,
                });
            }
            else if (parsed.layout === "process_timeline" && parsed.steps) {
                for (const s of parsed.steps)
                    textBank.push(s.label, s.description);
                await slideEngine.buildProcessTimeline({
                    presentationPath: writeTarget,
                    slideNumber: args.slide_number,
                    title: parsed.title,
                    subtitleContext: parsed.subtitleContext,
                    presenter,
                    palette,
                    steps: parsed.steps,
                    bottomTakeaway: parsed.bottomTakeaway,
                });
            }
            const copyAudit = validateSlideCopy(textBank);
            const originalShaAfter = await sha256IfExists(originalPath);
            let thumbnailInfo = null;
            if (args.export_thumbnail) {
                const outPath = await slideEngine.exportThumbnail(writeTarget, args.slide_number);
                const fileUri = `file:///${outPath.replace(/\\/g, "/")}`;
                thumbnailInfo = {
                    localPath: outPath,
                    fileUri,
                    markdownPreview: `![Slide ${args.slide_number}](${fileUri})`,
                };
            }
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            status: args.preview_mode ? "PREVIEW_ONLY" : "SUCCESS",
                            previewOnly: args.preview_mode,
                            originalModified: args.preview_mode ? false : originalShaBefore !== originalShaAfter,
                            originalSha256Before: originalShaBefore,
                            originalSha256After: originalShaAfter,
                            presentationPath: originalPath,
                            outputPath: writeTarget,
                            designId: args.design_id ?? null,
                            slideNumber: args.slide_number,
                            selectedLayout: parsed.layout,
                            parsedPayload: {
                                kpiMetrics: parsed.kpiMetrics ?? null,
                                swotData: parsed.swotData ?? null,
                                columns: parsed.columns ?? null,
                                steps: parsed.steps ?? null,
                            },
                            paletteApplied: {
                                id: palette.id,
                                name: palette.name,
                                accent: palette.accent,
                                secondary: palette.secondary ?? null,
                            },
                            dataSummary: {
                                sourceType: isFile ? "file_path" : "inline_raw",
                                parsedTitle: parsed.title,
                                subtitleContext: parsed.subtitleContext ?? null,
                                itemsCount: parsed.kpiMetrics?.length ??
                                    (parsed.swotData
                                        ? parsed.swotData.strengths.length +
                                            parsed.swotData.weaknesses.length +
                                            parsed.swotData.opportunities.length +
                                            parsed.swotData.threats.length
                                        : 0) +
                                        (parsed.columns?.length ?? 0) +
                                        (parsed.steps?.length ?? 0),
                            },
                            copyAudit: {
                                tasteScore: `${copyAudit.score}/100`,
                                wordBudget: `${copyAudit.wordCount} từ`,
                                warnings: copyAudit.warnings,
                            },
                            thumbnail: thumbnailInfo,
                        }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            runErrored = true;
            return {
                isError: true,
                content: [
                    {
                        type: "text",
                        text: `Error generating slide from data: ${err.message || String(err)}`,
                    },
                ],
            };
        }
        finally {
            if (previewCleanup && (runErrored || !args.preview_mode)) {
                await fs.rm(previewCleanup, { recursive: true, force: true }).catch(() => { });
            }
        }
    });
    // Tool 5: canva_execute_layout_script
    server.registerTool("canva_execute_layout_script", {
        title: "Execute Declarative Layout Operations",
        description: "Thực thi các thao tác bố cục có cấu trúc (add_textbox, add_shape, add_card, add_metric, add_chart, add_table, add_image, add_connector, set_palette, set_font, move_element, resize_element, update_text, delete_element) trực tiếp trên tệp .pptx một cách nguyên tử, không xóa các shape khác.",
        inputSchema: z.object({
            script_type: z
                .enum(["declarative_json", "python", "javascript"])
                .default("declarative_json"),
            operations: z
                .array(z.object({
                action: z.enum(DECLARATIVE_ACTIONS),
                params: z.record(z.string(), z.any()),
            }))
                .optional()
                .describe("Danh sách thao tác Declarative JSON thực thi trực tiếp trên slide"),
            code: z.string().optional().describe("Chỉ khả dụng khi bật CANVA_MCP_EXECUTION_MODE=sandboxed_script"),
            presentation_path: z.string().optional().describe("Đường dẫn tệp .pptx mục tiêu"),
            slide_number: z.number().int().min(1).default(1).describe("Số thứ tự slide mục tiêu"),
            palette_id: z.string().optional(),
            export_thumbnail: z.boolean().default(false),
            preview_mode: z.boolean().default(false).describe("Chế độ xem trước không thay đổi file gốc"),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
        },
    }, async (args) => {
        let runErrored = false;
        try {
            const execMode = process.env.CANVA_MCP_EXECUTION_MODE || CANVA_MCP_EXECUTION_MODE || "declarative_json_only";
            const originalPath = resolvePresentationPath(args.presentation_path);
            // Branch 1: Declarative JSON Layout Engine (Real execution against PPTX)
            if (args.script_type === "declarative_json" || (args.operations && args.operations.length > 0)) {
                const ops = (args.operations || []);
                if (ops.length === 0) {
                    return {
                        isError: true,
                        content: [
                            {
                                type: "text",
                                text: "VALIDATION_ERROR: 'operations' must be a non-empty array when using declarative_json.",
                            },
                        ],
                    };
                }
                let writeTarget = originalPath;
                const originalShaBefore = await sha256IfExists(originalPath);
                let previewDirToClean = null;
                let previewErrored = false;
                try {
                    if (args.preview_mode) {
                        const prep = await preparePreviewCopy(originalPath);
                        writeTarget = prep.previewPath;
                        previewDirToClean = prep.cleanupDir;
                    }
                    const palette = args.palette_id ? getTastePalette(args.palette_id) : undefined;
                    const execRes = await slideEngine.executeDeclarativeOps({
                        presentationPath: writeTarget,
                        slideNumber: args.slide_number,
                        operations: ops,
                        palette,
                        backup: !args.preview_mode,
                    });
                    const originalShaAfter = await sha256IfExists(originalPath);
                    let thumbnailInfo = null;
                    if (args.export_thumbnail) {
                        const outPath = await slideEngine.exportThumbnail(writeTarget, args.slide_number);
                        const fileUri = `file:///${outPath.replace(/\\/g, "/")}`;
                        thumbnailInfo = {
                            localPath: outPath,
                            fileUri,
                            markdownPreview: `![Slide ${args.slide_number}](${fileUri})`,
                        };
                    }
                    return {
                        content: [
                            {
                                type: "text",
                                text: JSON.stringify({
                                    status: args.preview_mode ? "PREVIEW_ONLY" : "SUCCESS",
                                    previewOnly: args.preview_mode,
                                    originalModified: args.preview_mode ? false : originalShaBefore !== originalShaAfter,
                                    originalSha256Before: originalShaBefore,
                                    originalSha256After: originalShaAfter,
                                    engine: "Declarative JSON Layout Engine",
                                    presentationPath: originalPath,
                                    outputPath: execRes.presentationPath,
                                    targetSlide: args.slide_number,
                                    shapesBefore: execRes.shapesBefore,
                                    shapesAfter: execRes.shapesAfter,
                                    operationsAppliedCount: execRes.operationsAppliedCount,
                                    appliedOperations: execRes.appliedOperations,
                                    sha256: execRes.sha256,
                                    backup: execRes.backup,
                                    thumbnail: thumbnailInfo,
                                }, null, 2),
                            },
                        ],
                    };
                }
                catch (innerErr) {
                    previewErrored = true;
                    throw innerErr;
                }
                finally {
                    if (previewDirToClean && previewErrored) {
                        await fs.rm(previewDirToClean, { recursive: true, force: true }).catch(() => { });
                    }
                }
            }
            // Branch 2: Arbitrary script execution disabled by default (regex blocklist is NOT a sandbox)
            if (execMode !== "unsafe_dev_script") {
                return {
                    isError: true,
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify({
                                status: "SECURITY_ENFORCEMENT_ERROR",
                                errorCode: "ARBITRARY_CODE_EXECUTION_DISABLED",
                                message: "Arbitrary Python/JS execution is disabled by default (CANVA_MCP_EXECUTION_MODE=declarative_json_only). Use declarative 'operations' instead.",
                                supportedDeclarativeActions: [...DECLARATIVE_ACTIONS],
                            }, null, 2),
                        },
                    ],
                };
            }
            const code = args.code || "";
            if (!code.trim()) {
                throw new Error("Provide 'code' or declarative 'operations'.");
            }
            if (args.preview_mode) {
                return {
                    isError: true,
                    content: [
                        {
                            type: "text",
                            text: "Arbitrary script mode cannot run in guaranteed preview_mode; use declarative_json operations.",
                        },
                    ],
                };
            }
            const tempDir = path.join(getArtifactDirectory("dev_sandbox"), "scripts");
            await fs.mkdir(tempDir, { recursive: true, mode: 0o700 });
            const ext = args.script_type === "python" ? "py" : "js";
            const tempScript = path.join(tempDir, `sandbox_${Date.now()}.${ext}`);
            let runErrored = false;
            try {
                await fs.writeFile(tempScript, code, "utf-8");
                const cmd = args.script_type === "python" ? "python" : "node";
                const res = await execFileAsync(cmd, [tempScript], { timeout: 500 });
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify({
                                status: "SUCCESS",
                                engine: "Dev Script Runner (Not a full OS sandbox; use declarative_json in production)",
                                scriptType: args.script_type,
                                output: res.stdout.trim(),
                                errorOutput: res.stderr ? res.stderr.trim() : null,
                            }, null, 2),
                        },
                    ],
                };
            }
            finally {
                await fs.unlink(tempScript).catch(() => { });
            }
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error executing layout operations: ${err.message || String(err)}` }],
            };
        }
    });
}
function parseInputData(rawData, layoutPref, customTitle, customSubtitle, customTakeaway) {
    const trimmed = rawData.trim();
    if (!trimmed) {
        throw new Error("VALIDATION_ERROR: Input data is empty.");
    }
    let parsedJson = null;
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
        try {
            parsedJson = JSON.parse(trimmed);
        }
        catch (err) {
            throw new Error(`VALIDATION_ERROR: Invalid JSON input (${err.message}).`);
        }
    }
    if (parsedJson !== null) {
        if (Array.isArray(parsedJson)) {
            if (parsedJson.length === 0) {
                throw new Error("VALIDATION_ERROR: Input JSON array is empty.");
            }
            const sample = parsedJson[0] || {};
            const sampleKeys = Object.keys(sample).map((k) => k.toLowerCase());
            if (layoutPref === "process_timeline" ||
                (layoutPref === "auto" &&
                    sampleKeys.some((k) => k.includes("step") || k.includes("phase") || k.includes("roadmap")))) {
                const steps = parsedJson.map((item, idx) => {
                    const stepNum = formatScalarValue(item.stepNumber) ??
                        formatScalarValue(item.step) ??
                        formatScalarValue(item.phase) ??
                        `0${idx + 1}`;
                    const label = formatScalarValue(item.label) ??
                        formatScalarValue(item.title) ??
                        formatScalarValue(item.name);
                    const description = formatScalarValue(item.description) ??
                        formatScalarValue(item.desc) ??
                        formatScalarValue(item.detail);
                    if (!label) {
                        throw new Error(`VALIDATION_ERROR: Timeline row ${idx + 1} is missing 'label' or 'title'.`);
                    }
                    return {
                        stepNumber: stepNum,
                        label,
                        description: description ?? "",
                        isHero: Boolean(item.isHero ?? item.highlight ?? false),
                    };
                });
                return {
                    layout: "process_timeline",
                    title: customTitle ?? "Process Timeline",
                    subtitleContext: customSubtitle,
                    steps: steps.slice(0, 5),
                    bottomTakeaway: customTakeaway,
                };
            }
            if (layoutPref === "card_comparison" ||
                (layoutPref === "auto" &&
                    sampleKeys.some((k) => k.includes("scenario") || k.includes("model") || k.includes("valscore")))) {
                const columns = parsedJson.map((item, idx) => {
                    const badge = formatScalarValue(item.badge) ??
                        formatScalarValue(item.name) ??
                        formatScalarValue(item.model) ??
                        formatScalarValue(item.scenario);
                    if (!badge) {
                        throw new Error(`VALIDATION_ERROR: Comparison row ${idx + 1} is missing 'badge', 'name', or 'model'.`);
                    }
                    return {
                        badge,
                        isHero: Boolean(item.isHero ?? item.highlight ?? false),
                        paramLabel: formatScalarValue(item.paramLabel),
                        paramVal: formatScalarValue(item.paramVal) ??
                            formatScalarValue(item.param) ??
                            formatScalarValue(item.parameter),
                        scoreLabel: formatScalarValue(item.scoreLabel),
                        valScore: formatScalarValue(item.valScore) ??
                            formatScalarValue(item.score) ??
                            formatScalarValue(item.accuracy) ??
                            formatScalarValue(item.value),
                        struct: formatScalarValue(item.struct) ??
                            formatScalarValue(item.architecture) ??
                            formatScalarValue(item.tree),
                        impact: formatScalarValue(item.impact) ?? formatScalarValue(item.result),
                        desc: formatScalarValue(item.desc) ??
                            formatScalarValue(item.description) ??
                            formatScalarValue(item.note),
                    };
                });
                return {
                    layout: "card_comparison",
                    title: customTitle ?? "Scenario & Model Comparison",
                    subtitleContext: customSubtitle,
                    columns: columns.slice(0, 5),
                    bottomTakeaway: customTakeaway,
                };
            }
            // KPI Dashboard from JSON Array — preserve 0, false, and negative numbers!
            const kpis = parsedJson.map((item, idx) => {
                const label = formatScalarValue(item.label) ??
                    formatScalarValue(item.metric) ??
                    formatScalarValue(item.name) ??
                    formatScalarValue(item.kpi);
                if (!label) {
                    throw new Error(`VALIDATION_ERROR: KPI row ${idx + 1} is missing a label/metric/name field.`);
                }
                const value = formatScalarValue(item.value) ??
                    formatScalarValue(item.val) ??
                    formatScalarValue(item.score);
                if (value === undefined) {
                    throw new Error(`VALIDATION_ERROR: KPI '${label}' is missing an explicit numeric or string value (cannot be null/empty).`);
                }
                const subtext = formatScalarValue(item.subtext) ??
                    formatScalarValue(item.desc) ??
                    formatScalarValue(item.note) ??
                    "";
                const status = item.status === "success" || item.status === "warning" || item.status === "danger" || item.status === "normal"
                    ? item.status
                    : "normal";
                return { label: label.toUpperCase(), value, subtext, status };
            });
            return {
                layout: "kpi_dashboard",
                title: customTitle ?? "KPI Metrics Summary",
                subtitleContext: customSubtitle,
                kpiMetrics: kpis.slice(0, 4),
                bottomTakeaway: customTakeaway,
            };
        }
        if (typeof parsedJson === "object") {
            if (layoutPref === "swot_matrix" ||
                parsedJson.strengths !== undefined ||
                parsedJson.weaknesses !== undefined ||
                parsedJson.opportunities !== undefined ||
                parsedJson.threats !== undefined) {
                const s = Array.isArray(parsedJson.strengths) ? parsedJson.strengths.map(String) : [];
                const w = Array.isArray(parsedJson.weaknesses) ? parsedJson.weaknesses.map(String) : [];
                const o = Array.isArray(parsedJson.opportunities) ? parsedJson.opportunities.map(String) : [];
                const t = Array.isArray(parsedJson.threats) ? parsedJson.threats.map(String) : [];
                if (s.length + w.length + o.length + t.length === 0) {
                    throw new Error("VALIDATION_ERROR: SWOT object has no entries.");
                }
                return {
                    layout: "swot_matrix",
                    title: customTitle ?? formatScalarValue(parsedJson.title) ?? "SWOT Analysis",
                    subtitleContext: customSubtitle ?? formatScalarValue(parsedJson.subtitle),
                    swotData: {
                        strengths: s.slice(0, 4),
                        weaknesses: w.slice(0, 4),
                        opportunities: o.slice(0, 4),
                        threats: t.slice(0, 4),
                    },
                    bottomTakeaway: customTakeaway ?? formatScalarValue(parsedJson.takeaway),
                };
            }
            if (layoutPref === "process_timeline" || parsedJson.steps || parsedJson.timeline) {
                const rawSteps = parsedJson.steps ?? parsedJson.timeline ?? [];
                if (!Array.isArray(rawSteps) || rawSteps.length === 0) {
                    throw new Error("VALIDATION_ERROR: Timeline 'steps' array is empty.");
                }
                const steps = rawSteps.map((s, idx) => {
                    const label = formatScalarValue(s.label) ?? formatScalarValue(s.title);
                    if (!label)
                        throw new Error(`VALIDATION_ERROR: Step ${idx + 1} missing label/title.`);
                    return {
                        stepNumber: formatScalarValue(s.stepNumber) ?? formatScalarValue(s.step) ?? `0${idx + 1}`,
                        label,
                        description: formatScalarValue(s.description) ?? formatScalarValue(s.desc) ?? "",
                        isHero: Boolean(s.isHero ?? false),
                    };
                });
                return {
                    layout: "process_timeline",
                    title: customTitle ?? formatScalarValue(parsedJson.title) ?? "Process Timeline",
                    subtitleContext: customSubtitle ?? formatScalarValue(parsedJson.subtitle),
                    steps: steps.slice(0, 5),
                    bottomTakeaway: customTakeaway ?? formatScalarValue(parsedJson.takeaway),
                };
            }
            if (layoutPref === "card_comparison" || parsedJson.columns || parsedJson.experiments) {
                const rawCols = parsedJson.columns ?? parsedJson.experiments ?? [];
                if (!Array.isArray(rawCols) || rawCols.length === 0) {
                    throw new Error("VALIDATION_ERROR: Comparison 'columns' array is empty.");
                }
                const columns = rawCols.map((c, idx) => {
                    const badge = formatScalarValue(c.badge) ?? formatScalarValue(c.name);
                    if (!badge)
                        throw new Error(`VALIDATION_ERROR: Comparison column ${idx + 1} missing badge/name.`);
                    return {
                        badge,
                        isHero: Boolean(c.isHero ?? false),
                        paramLabel: formatScalarValue(c.paramLabel),
                        paramVal: formatScalarValue(c.paramVal) ?? formatScalarValue(c.param),
                        scoreLabel: formatScalarValue(c.scoreLabel),
                        valScore: formatScalarValue(c.valScore) ?? formatScalarValue(c.score) ?? formatScalarValue(c.value),
                        struct: formatScalarValue(c.struct),
                        impact: formatScalarValue(c.impact),
                        desc: formatScalarValue(c.desc) ?? formatScalarValue(c.description),
                    };
                });
                return {
                    layout: "card_comparison",
                    title: customTitle ?? formatScalarValue(parsedJson.title) ?? "Comparison",
                    subtitleContext: customSubtitle ?? formatScalarValue(parsedJson.subtitle),
                    columns: columns.slice(0, 5),
                    bottomTakeaway: customTakeaway ?? formatScalarValue(parsedJson.takeaway),
                };
            }
            const rawKpis = parsedJson.kpi_metrics ?? parsedJson.metrics ?? [];
            if (!Array.isArray(rawKpis) || rawKpis.length === 0) {
                throw new Error("VALIDATION_ERROR: JSON object must contain kpi_metrics, metrics, columns, steps, or SWOT fields.");
            }
            const kpis = rawKpis.map((k, idx) => {
                const label = formatScalarValue(k.label) ?? formatScalarValue(k.metric) ?? formatScalarValue(k.name);
                if (!label)
                    throw new Error(`VALIDATION_ERROR: Metric ${idx + 1} missing label.`);
                const value = formatScalarValue(k.value) ?? formatScalarValue(k.val) ?? formatScalarValue(k.score);
                if (value === undefined)
                    throw new Error(`VALIDATION_ERROR: Metric '${label}' missing value.`);
                return {
                    label: label.toUpperCase(),
                    value,
                    subtext: formatScalarValue(k.subtext) ?? formatScalarValue(k.desc) ?? "",
                    status: (k.status ?? "normal"),
                };
            });
            return {
                layout: "kpi_dashboard",
                title: customTitle ?? formatScalarValue(parsedJson.title) ?? "KPI Metrics Summary",
                subtitleContext: customSubtitle ?? formatScalarValue(parsedJson.subtitle),
                kpiMetrics: kpis.slice(0, 4),
                diagnosticBoxes: Array.isArray(parsedJson.diagnostic_boxes) ? parsedJson.diagnostic_boxes : undefined,
                bottomTakeaway: customTakeaway ?? formatScalarValue(parsedJson.takeaway),
            };
        }
    }
    // RFC-4180 CSV/TSV Parsing
    const table = parseCsvTable(trimmed);
    const headersLower = table.headers.map((h) => h.toLowerCase());
    if (layoutPref === "swot_matrix" ||
        (layoutPref === "auto" &&
            headersLower.some((h) => h.includes("swot") || h === "category" || h === "quadrant"))) {
        const swot = {
            strengths: [],
            weaknesses: [],
            opportunities: [],
            threats: [],
        };
        for (const row of table.rows) {
            const cat = (row[0] ?? "").toLowerCase();
            const text = formatScalarValue(row[1]) ?? formatScalarValue(row[0]);
            if (!text)
                continue;
            if (cat.startsWith("s") || cat.includes("mạnh") || cat.includes("strength"))
                swot.strengths.push(text);
            else if (cat.startsWith("w") || cat.includes("yếu") || cat.includes("weak"))
                swot.weaknesses.push(text);
            else if (cat.startsWith("o") || cat.includes("cơ hội") || cat.includes("opportun"))
                swot.opportunities.push(text);
            else if (cat.startsWith("t") || cat.includes("thách thức") || cat.includes("threat"))
                swot.threats.push(text);
            else
                throw new Error(`VALIDATION_ERROR: Unrecognized SWOT category '${row[0]}'.`);
        }
        return {
            layout: "swot_matrix",
            title: customTitle ?? "SWOT Matrix",
            subtitleContext: customSubtitle,
            swotData: {
                strengths: swot.strengths.slice(0, 4),
                weaknesses: swot.weaknesses.slice(0, 4),
                opportunities: swot.opportunities.slice(0, 4),
                threats: swot.threats.slice(0, 4),
            },
            bottomTakeaway: customTakeaway,
        };
    }
    if (layoutPref === "process_timeline" ||
        (layoutPref === "auto" &&
            headersLower.some((h) => h.includes("step") || h.includes("phase") || h.includes("mốc")))) {
        const steps = table.rows.map((r, i) => {
            const stepNumber = formatScalarValue(r[0]) ?? `0${i + 1}`;
            const label = formatScalarValue(r[1]);
            if (!label)
                throw new Error(`VALIDATION_ERROR: CSV timeline row ${i + 1} missing step label.`);
            return {
                stepNumber,
                label,
                description: formatScalarValue(r[2]) ?? "",
                isHero: false,
            };
        });
        return {
            layout: "process_timeline",
            title: customTitle ?? "Process Timeline",
            subtitleContext: customSubtitle,
            steps: steps.slice(0, 5),
            bottomTakeaway: customTakeaway,
        };
    }
    if (layoutPref === "card_comparison" ||
        (layoutPref === "auto" &&
            headersLower.some((h) => h.includes("model") || h.includes("scenario") || h.includes("baseline")))) {
        const columns = table.rows.map((r, i) => {
            const badge = formatScalarValue(r[0]);
            if (!badge)
                throw new Error(`VALIDATION_ERROR: CSV comparison row ${i + 1} missing model/scenario name.`);
            return {
                badge,
                isHero: false,
                paramVal: formatScalarValue(r[1]),
                valScore: formatScalarValue(r[2]),
                struct: formatScalarValue(r[3]),
                impact: formatScalarValue(r[4]),
                desc: formatScalarValue(r[5]),
            };
        });
        return {
            layout: "card_comparison",
            title: customTitle ?? "Model & Scenario Comparison",
            subtitleContext: customSubtitle,
            columns: columns.slice(0, 5),
            bottomTakeaway: customTakeaway,
        };
    }
    // Default CSV -> KPI Dashboard using real values (0 preserved, missing rejected)
    const kpis = table.rows.map((r, i) => {
        const label = formatScalarValue(r[0]);
        const value = formatScalarValue(r[1]);
        if (!label || value === undefined) {
            throw new Error(`VALIDATION_ERROR: CSV row ${i + 1} must provide both label (col 1) and value (col 2).`);
        }
        const subtext = formatScalarValue(r[2]) ?? "";
        const rawStatus = (r[3] ?? "").trim().toLowerCase();
        const status = rawStatus === "success" || rawStatus === "warning" || rawStatus === "danger" || rawStatus === "normal"
            ? rawStatus
            : "normal";
        return { label: label.toUpperCase(), value, subtext, status };
    });
    return {
        layout: "kpi_dashboard",
        title: customTitle ?? "KPI Metrics Report",
        subtitleContext: customSubtitle,
        kpiMetrics: kpis.slice(0, 4),
        bottomTakeaway: customTakeaway,
    };
}
//# sourceMappingURL=visual-tools.js.map