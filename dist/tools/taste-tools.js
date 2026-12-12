import path from "path";
import * as z from "zod/v4";
import { SlideEngine } from "../engine/slide-engine.js";
import { auditEntireDeck } from "../engine/deck-auditor.js";
import { getArtifactDirectory } from "../utils/export-utils.js";
import { getTastePalette, listTastePalettes, validateSlideCopy, DEFAULT_PALETTE_ID, } from "../taste/index.js";
import { resolvePresentationPath, resolvePresenter } from "../utils/path-guard.js";
const slideEngine = new SlideEngine();
export function registerTasteTools(server) {
    // Tool 1: canva_list_taste_palettes
    server.registerTool("canva_list_taste_palettes", {
        title: "List Curated Taste Palettes",
        description: "Tra cứu danh sách các bảng màu thiết kế tích hợp (light-neutral, dark, warm, cool, mono-accent, brand).",
        inputSchema: z.object({
            tag_filter: z
                .string()
                .optional()
                .describe("Lọc theo thẻ tag: 'light-neutral', 'dark', 'brand', 'mono-accent', 'warm', 'cool'"),
            limit: z.number().int().min(1).max(100).default(20).describe("Số lượng bảng màu tối đa trả về"),
        }),
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
        },
    }, async (args) => {
        const all = listTastePalettes(args.tag_filter);
        const items = all.slice(0, args.limit);
        const summary = items.map((p) => ({
            id: p.id,
            name: p.name,
            tags: p.tags,
            colors: {
                bg: p.bg,
                surface: p.surface,
                ink: p.ink,
                accent: p.accent,
                muted: p.muted,
                secondary: p.secondary ?? null,
            },
            note: p.note ?? null,
        }));
        return {
            content: [
                {
                    type: "text",
                    text: JSON.stringify({
                        total: all.length,
                        returned: items.length,
                        filter: args.tag_filter ?? "all",
                        palettes: summary,
                    }, null, 2),
                },
            ],
        };
    });
    // Tool 2: canva_validate_slide_copy
    server.registerTool("canva_validate_slide_copy", {
        title: "Validate Slide Copy (Anti-Slop Engine)",
        description: "Kiểm định nội dung slide: phát hiện từ ngữ sáo rỗng, kiểm tra số liệu dẫn chứng và mật độ từ ngữ.",
        inputSchema: z.object({
            texts: z.array(z.string()).min(1).describe("Danh sách đoạn văn bản trên slide"),
        }),
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
        },
    }, async (args) => {
        const audit = validateSlideCopy(args.texts);
        return {
            content: [
                {
                    type: "text",
                    text: JSON.stringify({
                        status: audit.valid ? "PASSED" : "NEEDS_IMPROVEMENT",
                        tasteScore: `${audit.score}/100`,
                        hasHardFact: audit.hasHardFact,
                        wordCount: audit.wordCount,
                        slopDetected: audit.slopDetected,
                        warnings: audit.warnings,
                        suggestions: audit.suggestions,
                    }, null, 2),
                },
            ],
        };
    });
    // Tool 3: canva_export_slide_thumbnail
    server.registerTool("canva_export_slide_thumbnail", {
        title: "Export Slide Thumbnail to PNG",
        description: "Kết xuất slide thực tế từ tệp .pptx thành hình ảnh PNG (1920x1080) qua PowerPoint COM/LibreOffice + PyMuPDF/Poppler, kiểm tra 10 tiêu chí chất lượng hình ảnh và tự động sửa lỗi bố cục tối đa 3 vòng.",
        inputSchema: z.object({
            presentation_path: z.string().describe("Đường dẫn tệp .pptx"),
            slide_number: z.number().int().min(1).describe("Số thứ tự slide (bắt đầu từ 1)"),
            output_path: z.string().optional().describe("Đường dẫn tệp ảnh PNG đích (tùy chọn)"),
            run_visual_qa: z.boolean().default(true).describe("Chạy kiểm tra 10 tiêu chí chất lượng sau render"),
            auto_repair: z.boolean().default(false).describe("Tự động sửa tràn chữ/chồng lấn/tương phản (tối đa 3 vòng)"),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
        },
    }, async (args) => {
        try {
            const targetPath = resolvePresentationPath(args.presentation_path);
            const resolvedOut = args.output_path ||
                path.join(getArtifactDirectory(), `${path.basename(targetPath, ".pptx")}_slide_${args.slide_number}.png`);
            if (args.run_visual_qa) {
                const feedback = await slideEngine.renderWithVisualFeedback({
                    presentationPath: targetPath,
                    slideNumber: args.slide_number,
                    outputPath: resolvedOut,
                    autoRepair: args.auto_repair,
                    maxRounds: 3,
                });
                const outPath = String(feedback.outputPath || resolvedOut);
                const fileUri = `file:///${outPath.replace(/\\/g, "/")}`;
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify({
                                status: feedback.ok ? "SUCCESS" : "QUALITY_WARNINGS",
                                message: `Rendered thumbnail for slide ${args.slide_number}.`,
                                localPath: outPath,
                                fileUri,
                                markdownPreview: `![Slide ${args.slide_number}](${fileUri})`,
                                visualFeedback: feedback,
                            }, null, 2),
                        },
                    ],
                };
            }
            const outPath = await slideEngine.exportThumbnail(targetPath, args.slide_number, args.output_path);
            const fileUri = `file:///${outPath.replace(/\\/g, "/")}`;
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            status: "SUCCESS",
                            message: `Rendered thumbnail for slide ${args.slide_number}.`,
                            localPath: outPath,
                            fileUri,
                            markdownPreview: `![Slide ${args.slide_number}](${fileUri})`,
                        }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error rendering slide thumbnail: ${err.message || String(err)}` }],
            };
        }
    });
    // Tool 4: canva_audit_entire_deck
    server.registerTool("canva_audit_entire_deck", {
        title: "Audit Entire Presentation Deck",
        description: "Quét toàn diện các slide trong tệp .pptx: kiểm tra cỡ chữ, từ sáo rỗng, số liệu định lượng, mật độ từ và huy hiệu người trình bày (nếu yêu cầu).",
        inputSchema: z.object({
            presentation_path: z.string().describe("Đường dẫn tệp .pptx bài thuyết trình"),
            expected_presenter: z.string().optional().describe("Tên người trình bày mong đợi (tùy chọn)"),
            require_presenter: z.boolean().default(false).describe("Bắt buộc kiểm tra presenter badge hay không"),
            min_body_font_pt: z.number().min(8).max(48).default(16).describe("Ngưỡng cỡ chữ tối thiểu cho nội dung"),
        }),
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
        },
    }, async (args) => {
        try {
            const targetPath = resolvePresentationPath(args.presentation_path);
            const report = await auditEntireDeck(targetPath, {
                expectedPresenter: args.expected_presenter,
                requirePresenter: args.require_presenter,
                minBodyFontPt: args.min_body_font_pt,
            });
            return {
                content: [{ type: "text", text: JSON.stringify(report, null, 2) }],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error auditing deck: ${err.message || String(err)}` }],
            };
        }
    });
    // Tool 5: canva_add_tasteful_slide
    server.registerTool("canva_add_tasteful_slide", {
        title: "Add Tasteful Slide",
        description: "Tạo hoặc cập nhật slide theo 25 bố cục hình học chuyên biệt (cover, table_of_contents, section_divider, kpi_dashboard, card_comparison, split_architecture, process_timeline, swot_matrix, team_grid, native_chart, confusion_matrix, pipeline_flow, problem_statement, research_methodology, dataset_overview, exploratory_data_analysis, model_comparison, feature_importance, results_and_discussion, conclusion, references, image_and_caption, full_width_image, quote, technical_architecture) với bảng màu chuẩn và đối tượng PowerPoint native.",
        inputSchema: z.object({
            presentation_path: z
                .string()
                .optional()
                .describe("Đường dẫn tệp .pptx bài thuyết trình (hoặc cấu hình DEFAULT_PRESENTATION_PATH)"),
            design_id: z.string().optional().describe("ID thiết kế Canva Cloud (tùy chọn)"),
            slide_number: z.number().int().min(1).default(1).describe("Vị trí slide (tính từ 1)"),
            layout_type: z.enum([
                "cover",
                "table_of_contents",
                "section_divider",
                "kpi_dashboard",
                "card_comparison",
                "split_architecture",
                "pipeline_flow",
                "ml_pipeline",
                "confusion_matrix",
                "native_chart",
                "process_timeline",
                "swot_matrix",
                "team_grid",
                "problem_statement",
                "research_methodology",
                "dataset_overview",
                "exploratory_data_analysis",
                "eda_summary",
                "model_comparison",
                "feature_importance",
                "results_and_discussion",
                "results_discussion",
                "conclusion",
                "references",
                "image_and_caption",
                "image_caption",
                "full_width_image",
                "quote",
                "technical_architecture",
            ]),
            palette_id: z.string().default(DEFAULT_PALETTE_ID),
            title: z.string(),
            subtitle_context: z.string().optional(),
            presenter: z.string().optional().describe("Tên người trình bày (tùy chọn)"),
            export_thumbnail: z.boolean().default(false),
            kpi_metrics: z
                .array(z.object({
                label: z.string(),
                value: z.union([z.string(), z.number()]),
                subtext: z.string().default(""),
                status: z.enum(["normal", "success", "warning", "danger"]).default("normal"),
            }))
                .min(2)
                .max(4)
                .optional(),
            diagnostic_boxes: z
                .array(z.object({
                title: z.string(),
                body: z.string(),
                type: z.enum(["warning", "solution", "insight", "methodology"]).default("insight"),
            }))
                .max(2)
                .optional(),
            columns: z
                .array(z.object({
                badge: z.string(),
                isHero: z.boolean().default(false),
                heroAccentColor: z.string().optional(),
                paramLabel: z.string().optional(),
                paramVal: z.union([z.string(), z.number()]).optional(),
                scoreLabel: z.string().optional(),
                valScore: z.union([z.string(), z.number()]).optional(),
                struct: z.string().optional(),
                impact: z.string().optional(),
                desc: z.string().optional(),
            }))
                .min(2)
                .max(5)
                .optional(),
            bottom_takeaway: z.string().optional(),
            left_panel: z
                .object({
                header: z.string(),
                points: z.array(z.object({ title: z.string(), desc: z.string() })),
            })
                .optional(),
            right_panel: z
                .object({
                header: z.string(),
                points: z.array(z.object({ title: z.string(), desc: z.string() })),
            })
                .optional(),
            bottom_banner: z
                .object({
                prefix: z.string().optional(),
                content: z.string(),
            })
                .optional(),
            pipeline_steps: z
                .array(z.object({
                stepNumber: z.union([z.string(), z.number()]),
                title: z.string(),
                desc: z.string(),
                tag: z.string().optional(),
                isHero: z.boolean().default(false),
            }))
                .min(2)
                .max(6)
                .optional(),
            confusion_matrix_data: z
                .object({
                matrix_title: z.string().optional(),
                matrix: z.object({
                    tp: z.object({ value: z.union([z.string(), z.number()]), label: z.string(), desc: z.string().optional() }),
                    tn: z.object({ value: z.union([z.string(), z.number()]), label: z.string(), desc: z.string().optional() }),
                    fp: z.object({ value: z.union([z.string(), z.number()]), label: z.string(), desc: z.string().optional() }),
                    fn: z.object({ value: z.union([z.string(), z.number()]), label: z.string(), desc: z.string().optional() }),
                }),
                metrics: z
                    .array(z.object({
                    label: z.string(),
                    value: z.union([z.string(), z.number()]),
                    subtext: z.string().optional(),
                }))
                    .max(4)
                    .optional(),
                clinical_insight: z
                    .object({
                    title: z.string(),
                    body: z.string(),
                })
                    .optional(),
            })
                .optional(),
            native_chart_data: z
                .object({
                chart_type: z.enum(["line", "column", "bar"]).default("line"),
                categories: z.array(z.string()).min(1),
                series: z.array(z.object({ name: z.string(), values: z.array(z.number()) })).min(1),
                side_panel: z
                    .object({
                    header: z.string(),
                    points: z.array(z.object({ title: z.string(), desc: z.string() })),
                })
                    .optional(),
            })
                .optional(),
            timeline_steps: z
                .array(z.object({
                stepNumber: z.union([z.number(), z.string()]).default(1),
                label: z.string(),
                description: z.string(),
                isHero: z.boolean().optional().default(false),
            }))
                .min(2)
                .max(6)
                .optional(),
            swot_data: z
                .object({
                strengths: z.array(z.string()).min(1).max(4),
                weaknesses: z.array(z.string()).min(1).max(4),
                opportunities: z.array(z.string()).min(1).max(4),
                threats: z.array(z.string()).min(1).max(4),
            })
                .optional(),
            team_members: z
                .array(z.object({
                name: z.string(),
                role: z.string(),
                avatarUrl: z.string().url().optional(),
                bio: z.string().optional(),
            }))
                .min(1)
                .max(6)
                .optional(),
            cover_data: z
                .object({
                subtitle: z.string().optional(),
                department: z.string().optional(),
                metaTags: z.array(z.string()).optional(),
            })
                .optional(),
            layout_payload: z
                .record(z.string(), z.unknown())
                .optional()
                .describe("Dữ liệu cấu trúc cho các bố cục mở rộng (sections, stages, parameters, summaryStats, columns, findings, models, features, resultsTable, discussionPoints, contributions, references, imagePath, quote, layers, specs, v.v.)"),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
        },
    }, async (args) => {
        try {
            const targetPath = resolvePresentationPath(args.presentation_path);
            const presenter = resolvePresenter(args.presenter);
            const palette = getTastePalette(args.palette_id);
            const textBank = [args.title];
            if (args.subtitle_context)
                textBank.push(args.subtitle_context);
            if (args.layout_type === "cover") {
                await slideEngine.buildCoverSlide({
                    presentationPath: targetPath,
                    slideNumber: args.slide_number,
                    title: args.title,
                    subtitle: args.cover_data?.subtitle ?? args.subtitle_context,
                    presenter,
                    palette,
                    department: args.cover_data?.department,
                    metaTags: args.cover_data?.metaTags,
                });
            }
            else if (args.layout_type === "kpi_dashboard") {
                if (!args.kpi_metrics || args.kpi_metrics.length === 0) {
                    throw new Error("Layout 'kpi_dashboard' requires 'kpi_metrics'.");
                }
                for (const m of args.kpi_metrics)
                    textBank.push(m.label, String(m.value), m.subtext);
                await slideEngine.buildKpiDashboard({
                    presentationPath: targetPath,
                    slideNumber: args.slide_number,
                    title: args.title,
                    subtitleContext: args.subtitle_context,
                    presenter,
                    palette,
                    kpiMetrics: args.kpi_metrics,
                    diagnosticBoxes: args.diagnostic_boxes,
                    bottomTakeaway: args.bottom_takeaway,
                });
            }
            else if (args.layout_type === "card_comparison") {
                if (!args.columns || args.columns.length === 0) {
                    throw new Error("Layout 'card_comparison' requires 'columns'.");
                }
                for (const c of args.columns) {
                    textBank.push(c.badge, String(c.paramVal ?? ""), String(c.valScore ?? ""), c.desc ?? "");
                }
                await slideEngine.buildComparisonMatrix({
                    presentationPath: targetPath,
                    slideNumber: args.slide_number,
                    title: args.title,
                    subtitleContext: args.subtitle_context,
                    presenter,
                    palette,
                    columns: args.columns,
                    bottomTakeaway: args.bottom_takeaway,
                });
            }
            else if (args.layout_type === "split_architecture") {
                if (!args.left_panel || !args.right_panel) {
                    throw new Error("Layout 'split_architecture' requires both 'left_panel' and 'right_panel'.");
                }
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
            }
            else if (args.layout_type === "pipeline_flow") {
                if (!args.pipeline_steps || args.pipeline_steps.length === 0) {
                    throw new Error("Layout 'pipeline_flow' requires 'pipeline_steps'.");
                }
                await slideEngine.buildPipelineSlide({
                    presentationPath: targetPath,
                    slideNumber: args.slide_number,
                    title: args.title,
                    subtitleContext: args.subtitle_context,
                    presenter,
                    palette,
                    steps: args.pipeline_steps,
                    bottomTakeaway: args.bottom_takeaway,
                });
            }
            else if (args.layout_type === "confusion_matrix") {
                if (!args.confusion_matrix_data) {
                    throw new Error("Layout 'confusion_matrix' requires 'confusion_matrix_data'.");
                }
                const cmd = args.confusion_matrix_data;
                await slideEngine.buildConfusionMatrix({
                    presentationPath: targetPath,
                    slideNumber: args.slide_number,
                    title: args.title,
                    subtitleContext: args.subtitle_context,
                    matrixTitle: cmd.matrix_title,
                    presenter,
                    palette,
                    matrix: cmd.matrix,
                    metrics: cmd.metrics,
                    clinicalInsight: cmd.clinical_insight,
                    bottomTakeaway: args.bottom_takeaway,
                });
            }
            else if (args.layout_type === "native_chart") {
                if (!args.native_chart_data) {
                    throw new Error("Layout 'native_chart' requires 'native_chart_data'.");
                }
                const ncd = args.native_chart_data;
                await slideEngine.buildNativeChart({
                    presentationPath: targetPath,
                    slideNumber: args.slide_number,
                    title: args.title,
                    subtitleContext: args.subtitle_context,
                    presenter,
                    palette,
                    chartType: ncd.chart_type,
                    categories: ncd.categories,
                    series: ncd.series,
                    sidePanel: ncd.side_panel,
                    bottomTakeaway: args.bottom_takeaway,
                });
            }
            else if (args.layout_type === "process_timeline") {
                if (!args.timeline_steps || args.timeline_steps.length === 0) {
                    throw new Error("Layout 'process_timeline' requires 'timeline_steps'.");
                }
                await slideEngine.buildProcessTimeline({
                    presentationPath: targetPath,
                    slideNumber: args.slide_number,
                    title: args.title,
                    subtitleContext: args.subtitle_context,
                    presenter,
                    palette,
                    steps: args.timeline_steps,
                    bottomTakeaway: args.bottom_takeaway,
                });
            }
            else if (args.layout_type === "swot_matrix") {
                if (!args.swot_data) {
                    throw new Error("Layout 'swot_matrix' requires 'swot_data'.");
                }
                await slideEngine.buildSwotMatrix({
                    presentationPath: targetPath,
                    slideNumber: args.slide_number,
                    title: args.title,
                    subtitleContext: args.subtitle_context,
                    presenter,
                    palette,
                    strengths: args.swot_data.strengths,
                    weaknesses: args.swot_data.weaknesses,
                    opportunities: args.swot_data.opportunities,
                    threats: args.swot_data.threats,
                    bottomTakeaway: args.bottom_takeaway,
                });
            }
            else if (args.layout_type === "team_grid") {
                if (!args.team_members || args.team_members.length === 0) {
                    throw new Error("Layout 'team_grid' requires 'team_members'.");
                }
                await slideEngine.buildTeamGrid({
                    presentationPath: targetPath,
                    slideNumber: args.slide_number,
                    title: args.title,
                    subtitleContext: args.subtitle_context,
                    presenter,
                    palette,
                    members: args.team_members,
                    bottomTakeaway: args.bottom_takeaway,
                });
            }
            else {
                // Extended Phase 3 geometric layouts (02-03, 13-25, plus ml_pipeline alias)
                const extra = args.layout_payload ?? {};
                await slideEngine.runLayout(args.layout_type, {
                    ...extra,
                    presentationPath: targetPath,
                    slideNumber: args.slide_number,
                    title: args.title,
                    subtitleContext: args.subtitle_context,
                    presenter,
                    palette,
                    ...(args.bottom_takeaway ? { bottomTakeaway: args.bottom_takeaway } : {}),
                    ...(args.pipeline_steps && args.layout_type === "ml_pipeline" ? { steps: args.pipeline_steps } : {}),
                });
            }
            const copyAudit = validateSlideCopy(textBank);
            let thumbnailInfo = null;
            if (args.export_thumbnail) {
                const outPath = await slideEngine.exportThumbnail(targetPath, args.slide_number);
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
                            status: "SUCCESS",
                            presentationPath: targetPath,
                            designId: args.design_id ?? null,
                            slideNumber: args.slide_number,
                            layoutType: args.layout_type,
                            paletteApplied: {
                                id: palette.id,
                                name: palette.name,
                                accent: palette.accent,
                                surface: palette.surface,
                                ink: palette.ink,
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
            return {
                isError: true,
                content: [{ type: "text", text: `Error designing tasteful slide: ${err.message || String(err)}` }],
            };
        }
    });
    // Tool 6: canva_add_process_timeline
    server.registerTool("canva_add_process_timeline", {
        title: "Add Process Timeline Slide",
        description: "Dựng slide lộ trình ngang (2–6 bước) với huy hiệu số thứ tự và đường nối vector.",
        inputSchema: z.object({
            presentation_path: z.string().optional().describe("Đường dẫn tệp .pptx"),
            design_id: z.string().optional(),
            slide_number: z.number().int().min(1).default(1),
            title: z.string(),
            subtitle_context: z.string().optional(),
            presenter: z.string().optional(),
            palette_id: z.string().default(DEFAULT_PALETTE_ID),
            steps: z
                .array(z.object({
                stepNumber: z.union([z.number(), z.string()]).default(1),
                label: z.string(),
                description: z.string(),
                isHero: z.boolean().optional().default(false),
            }))
                .min(2)
                .max(6),
            bottom_takeaway: z.string().optional(),
            export_thumbnail: z.boolean().default(false),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
        },
    }, async (args) => {
        try {
            const targetPath = resolvePresentationPath(args.presentation_path);
            const presenter = resolvePresenter(args.presenter);
            const palette = getTastePalette(args.palette_id);
            const textBank = [args.title];
            if (args.subtitle_context)
                textBank.push(args.subtitle_context);
            for (const s of args.steps)
                textBank.push(s.label, s.description);
            if (args.bottom_takeaway)
                textBank.push(args.bottom_takeaway);
            const copyAudit = validateSlideCopy(textBank);
            await slideEngine.buildProcessTimeline({
                presentationPath: targetPath,
                slideNumber: args.slide_number,
                title: args.title,
                subtitleContext: args.subtitle_context,
                presenter,
                palette,
                steps: args.steps,
                bottomTakeaway: args.bottom_takeaway,
            });
            let thumbnailInfo = null;
            if (args.export_thumbnail) {
                const outPath = await slideEngine.exportThumbnail(targetPath, args.slide_number);
                const fileUri = `file:///${outPath.replace(/\\/g, "/")}`;
                thumbnailInfo = { localPath: outPath, fileUri, markdownPreview: `![Slide ${args.slide_number}](${fileUri})` };
            }
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            status: "SUCCESS",
                            presentationPath: targetPath,
                            designId: args.design_id ?? null,
                            slideNumber: args.slide_number,
                            layoutType: "process_timeline",
                            copyAudit: { tasteScore: `${copyAudit.score}/100`, warnings: copyAudit.warnings },
                            thumbnail: thumbnailInfo,
                        }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error creating Process Timeline: ${err.message || String(err)}` }],
            };
        }
    });
    // Tool 7: canva_add_swot_matrix
    server.registerTool("canva_add_swot_matrix", {
        title: "Add SWOT Matrix Slide",
        description: "Dựng ma trận SWOT 2x2 với 4 khối màu phân biệt và kết luận tùy chọn.",
        inputSchema: z.object({
            presentation_path: z.string().optional().describe("Đường dẫn tệp .pptx"),
            design_id: z.string().optional(),
            slide_number: z.number().int().min(1).default(1),
            title: z.string(),
            subtitle_context: z.string().optional(),
            presenter: z.string().optional(),
            palette_id: z.string().default(DEFAULT_PALETTE_ID),
            strengths: z.array(z.string()).min(1).max(4),
            weaknesses: z.array(z.string()).min(1).max(4),
            opportunities: z.array(z.string()).min(1).max(4),
            threats: z.array(z.string()).min(1).max(4),
            bottom_takeaway: z.string().optional(),
            export_thumbnail: z.boolean().default(false),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
        },
    }, async (args) => {
        try {
            const targetPath = resolvePresentationPath(args.presentation_path);
            const presenter = resolvePresenter(args.presenter);
            const palette = getTastePalette(args.palette_id);
            const textBank = [args.title, ...args.strengths, ...args.weaknesses, ...args.opportunities, ...args.threats];
            if (args.subtitle_context)
                textBank.push(args.subtitle_context);
            if (args.bottom_takeaway)
                textBank.push(args.bottom_takeaway);
            const copyAudit = validateSlideCopy(textBank);
            await slideEngine.buildSwotMatrix({
                presentationPath: targetPath,
                slideNumber: args.slide_number,
                title: args.title,
                subtitleContext: args.subtitle_context,
                presenter,
                palette,
                strengths: args.strengths,
                weaknesses: args.weaknesses,
                opportunities: args.opportunities,
                threats: args.threats,
                bottomTakeaway: args.bottom_takeaway,
            });
            let thumbnailInfo = null;
            if (args.export_thumbnail) {
                const outPath = await slideEngine.exportThumbnail(targetPath, args.slide_number);
                const fileUri = `file:///${outPath.replace(/\\/g, "/")}`;
                thumbnailInfo = { localPath: outPath, fileUri, markdownPreview: `![Slide ${args.slide_number}](${fileUri})` };
            }
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            status: "SUCCESS",
                            presentationPath: targetPath,
                            designId: args.design_id ?? null,
                            slideNumber: args.slide_number,
                            layoutType: "swot_matrix",
                            copyAudit: { tasteScore: `${copyAudit.score}/100`, warnings: copyAudit.warnings },
                            thumbnail: thumbnailInfo,
                        }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error creating SWOT Matrix: ${err.message || String(err)}` }],
            };
        }
    });
    // Tool 8: canva_add_team_grid
    server.registerTool("canva_add_team_grid", {
        title: "Add Team Grid Slide",
        description: "Dựng lưới thẻ giới thiệu đội ngũ (1–6 thành viên) hỗ trợ ảnh tròn hoặc chữ cái đầu.",
        inputSchema: z.object({
            presentation_path: z.string().optional().describe("Đường dẫn tệp .pptx"),
            design_id: z.string().optional(),
            slide_number: z.number().int().min(1).default(1),
            title: z.string(),
            subtitle_context: z.string().optional(),
            presenter: z.string().optional(),
            palette_id: z.string().default(DEFAULT_PALETTE_ID),
            members: z
                .array(z.object({
                name: z.string(),
                role: z.string(),
                avatarUrl: z.string().url().optional(),
                bio: z.string().optional(),
            }))
                .min(1)
                .max(6),
            bottom_takeaway: z.string().optional(),
            export_thumbnail: z.boolean().default(false),
        }),
        annotations: {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
        },
    }, async (args) => {
        try {
            const targetPath = resolvePresentationPath(args.presentation_path);
            const presenter = resolvePresenter(args.presenter);
            const palette = getTastePalette(args.palette_id);
            const textBank = [args.title];
            if (args.subtitle_context)
                textBank.push(args.subtitle_context);
            for (const m of args.members) {
                textBank.push(m.name, m.role);
                if (m.bio)
                    textBank.push(m.bio);
            }
            if (args.bottom_takeaway)
                textBank.push(args.bottom_takeaway);
            const copyAudit = validateSlideCopy(textBank);
            await slideEngine.buildTeamGrid({
                presentationPath: targetPath,
                slideNumber: args.slide_number,
                title: args.title,
                subtitleContext: args.subtitle_context,
                presenter,
                palette,
                members: args.members,
                bottomTakeaway: args.bottom_takeaway,
            });
            let thumbnailInfo = null;
            if (args.export_thumbnail) {
                const outPath = await slideEngine.exportThumbnail(targetPath, args.slide_number);
                const fileUri = `file:///${outPath.replace(/\\/g, "/")}`;
                thumbnailInfo = { localPath: outPath, fileUri, markdownPreview: `![Slide ${args.slide_number}](${fileUri})` };
            }
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            status: "SUCCESS",
                            presentationPath: targetPath,
                            designId: args.design_id ?? null,
                            slideNumber: args.slide_number,
                            layoutType: "team_grid",
                            copyAudit: { tasteScore: `${copyAudit.score}/100`, warnings: copyAudit.warnings },
                            thumbnail: thumbnailInfo,
                        }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            return {
                isError: true,
                content: [{ type: "text", text: `Error creating Team Grid: ${err.message || String(err)}` }],
            };
        }
    });
}
//# sourceMappingURL=taste-tools.js.map