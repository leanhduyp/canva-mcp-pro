import * as z from "zod/v4";
import fs from "fs/promises";
import path from "path";
import { SlideEngine } from "../engine/slide-engine.js";
import { runPythonEngine } from "../engine/python-runner.js";
import { DEFAULT_PALETTE_ID, getTastePalette } from "../taste/palettes.js";
import { getDesignStyle } from "../design/styles.js";
import { getArtifactDirectory } from "../utils/export-utils.js";
import { resolvePresentationPath, resolvePresenter } from "../utils/path-guard.js";
import { STANDARD_OUTPUT_SCHEMA, assertNotCancelled, reportProgress, structuredError, structuredSuccess, } from "./mcp-helpers.js";
const slideEngine = new SlideEngine();
const DETAIL_LEVEL = z
    .enum(["summary", "standard", "detailed"])
    .default("summary")
    .describe("Response verbosity for token control");
export function registerPresentationTools(server) {
    // 1. presentation_create
    server.registerTool("presentation_create", {
        title: "Create Presentation",
        description: "Create a new 16:9 PPTX presentation, optionally with a cover slide.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            title: z.string().optional(),
            subtitle: z.string().optional(),
            presenter: z.string().optional(),
            style_id: z.string().optional(),
            palette_id: z.string().optional(),
            width_inches: z.number().min(4).max(40).default(20.0),
            height_inches: z.number().min(3).max(30).default(11.25),
            overwrite: z.boolean().default(false),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_create");
            const targetPath = resolvePresentationPath(args.presentation_path);
            const style = args.style_id ? getDesignStyle(args.style_id) : undefined;
            const palette = getTastePalette(args.palette_id || style?.recommendedPaletteId || DEFAULT_PALETTE_ID);
            const res = await runPythonEngine("presentation_create", {
                presentationPath: targetPath,
                title: args.title,
                subtitle: args.subtitle,
                presenter: resolvePresenter(args.presenter),
                palette,
                widthInches: args.width_inches,
                heightInches: args.height_inches,
                overwrite: args.overwrite,
            }, { signal: ctx?.mcpReq?.signal });
            return structuredSuccess({ status: "SUCCESS", ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_CREATE_ERROR", err.message || String(err));
        }
    });
    // 2. presentation_open
    server.registerTool("presentation_open", {
        title: "Open & Inspect Presentation",
        description: "Read PPTX dimensions, slide count, SHA-256, and slide title outline.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: true, idempotentHint: true },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_open");
            const targetPath = resolvePresentationPath(args.presentation_path);
            const res = await runPythonEngine("presentation_open", { presentationPath: targetPath }, { signal: ctx?.mcpReq?.signal });
            return structuredSuccess({ status: "SUCCESS", ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_OPEN_ERROR", err.message || String(err));
        }
    });
    // 3. presentation_list_slides
    server.registerTool("presentation_list_slides", {
        title: "List Slides (Paginated)",
        description: "List slides with pagination and configurable detail_level.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            offset: z.number().int().min(0).default(0),
            limit: z.number().int().min(1).max(100).default(20),
            detail_level: DETAIL_LEVEL,
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: true, idempotentHint: true },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_list_slides");
            const targetPath = resolvePresentationPath(args.presentation_path);
            const res = await runPythonEngine("presentation_list_slides", {
                presentationPath: targetPath,
                offset: args.offset,
                limit: args.limit,
                detailLevel: args.detail_level,
            }, { signal: ctx?.mcpReq?.signal });
            return structuredSuccess({ status: "SUCCESS", ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_LIST_ERROR", err.message || String(err));
        }
    });
    // 4. presentation_get_slide
    server.registerTool("presentation_get_slide", {
        title: "Get Slide Structure",
        description: "Inspect shapes, bounds, and geometry check results for one slide.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            slide_number: z.number().int().min(1),
            detail_level: DETAIL_LEVEL.default("standard"),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: true, idempotentHint: true },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_get_slide");
            const targetPath = resolvePresentationPath(args.presentation_path);
            const res = await runPythonEngine("presentation_get_slide", {
                presentationPath: targetPath,
                slideNumber: args.slide_number,
                detailLevel: args.detail_level,
            }, { signal: ctx?.mcpReq?.signal });
            return structuredSuccess({ status: "SUCCESS", ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_GET_ERROR", err.message || String(err));
        }
    });
    // 5. presentation_duplicate_slide
    server.registerTool("presentation_duplicate_slide", {
        title: "Duplicate Slide",
        description: "Clone a slide cleanly to a target index with automatic backup.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            source_slide_number: z.number().int().min(1),
            target_slide_number: z.number().int().min(1).optional(),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_duplicate_slide");
            const targetPath = resolvePresentationPath(args.presentation_path);
            const res = await runPythonEngine("presentation_duplicate_slide", {
                presentationPath: targetPath,
                sourceSlideNumber: args.source_slide_number,
                targetSlideNumber: args.target_slide_number,
            }, { signal: ctx?.mcpReq?.signal });
            return structuredSuccess({ status: "SUCCESS", ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_DUPLICATE_ERROR", err.message || String(err));
        }
    });
    // 6. presentation_move_slide
    server.registerTool("presentation_move_slide", {
        title: "Move / Reorder Slide",
        description: "Move a slide to a new 1-based position losslessly.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            from_slide_number: z.number().int().min(1),
            to_slide_number: z.number().int().min(1),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_move_slide");
            const targetPath = resolvePresentationPath(args.presentation_path);
            const res = await runPythonEngine("presentation_move_slide", {
                presentationPath: targetPath,
                fromSlideNumber: args.from_slide_number,
                toSlideNumber: args.to_slide_number,
            }, { signal: ctx?.mcpReq?.signal });
            return structuredSuccess({ status: "SUCCESS", ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_MOVE_ERROR", err.message || String(err));
        }
    });
    // 7. presentation_delete_slide
    server.registerTool("presentation_delete_slide", {
        title: "Delete Slide",
        description: "Delete a slide cleanly while creating a recoverable backup first.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            slide_number: z.number().int().min(1),
            allow_empty: z.boolean().default(false),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_delete_slide");
            const targetPath = resolvePresentationPath(args.presentation_path);
            const res = await runPythonEngine("presentation_delete_slide", {
                presentationPath: targetPath,
                slideNumber: args.slide_number,
                allowEmpty: args.allow_empty,
            }, { signal: ctx?.mcpReq?.signal });
            return structuredSuccess({ status: "SUCCESS", ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_DELETE_ERROR", err.message || String(err));
        }
    });
    // 8. presentation_update_element
    server.registerTool("presentation_update_element", {
        title: "Update Slide Element",
        description: "Update text, position, size, or typography of a specific shape without replacing sibling shapes.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            slide_number: z.number().int().min(1).default(1),
            shape_name: z.string().optional(),
            element_id: z.number().int().optional(),
            shape_index: z.number().int().min(0).optional(),
            text: z.string().optional(),
            x: z.number().optional(),
            y: z.number().optional(),
            w: z.number().optional(),
            h: z.number().optional(),
            font_name: z.string().optional(),
            font_size: z.number().optional(),
            color: z.string().optional(),
            bold: z.boolean().optional(),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_update_element");
            const targetPath = resolvePresentationPath(args.presentation_path);
            const res = await runPythonEngine("presentation_update_element", {
                presentationPath: targetPath,
                slideNumber: args.slide_number,
                shapeName: args.shape_name,
                elementId: args.element_id,
                shapeIndex: args.shape_index,
                text: args.text,
                x: args.x,
                y: args.y,
                w: args.w,
                h: args.h,
                fontName: args.font_name,
                fontSize: args.font_size,
                color: args.color,
                bold: args.bold,
            }, { signal: ctx?.mcpReq?.signal });
            return structuredSuccess({ status: "SUCCESS", ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_UPDATE_ELEMENT_ERROR", err.message || String(err));
        }
    });
    // 9. presentation_apply_theme
    server.registerTool("presentation_apply_theme", {
        title: "Apply Design Style & Palette",
        description: "Apply a centralized Design Style / WCAG palette and font stack to target slides.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            style_id: z.string().optional(),
            palette_id: z.string().optional(),
            font_name: z.string().optional(),
            slide_numbers: z.array(z.number().int().min(1)).optional(),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_apply_theme");
            const targetPath = resolvePresentationPath(args.presentation_path);
            const style = args.style_id ? getDesignStyle(args.style_id) : undefined;
            const palette = getTastePalette(args.palette_id || style?.recommendedPaletteId || DEFAULT_PALETTE_ID);
            const res = await runPythonEngine("presentation_apply_theme", {
                presentationPath: targetPath,
                palette,
                fontName: args.font_name || style?.bodyFont,
                slideNumbers: args.slide_numbers,
            }, { signal: ctx?.mcpReq?.signal });
            return structuredSuccess({ status: "SUCCESS", paletteId: palette.id, ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_APPLY_THEME_ERROR", err.message || String(err));
        }
    });
    // 10. presentation_generate_from_outline
    server.registerTool("presentation_generate_from_outline", {
        title: "Generate Multi-Slide Deck from Outline",
        description: "Render a structured slide outline through the 8-stage Geometry/Style/PPTX pipeline.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            slides: z.array(z.record(z.string(), z.unknown())).min(1),
            style_id: z.string().optional(),
            palette_id: z.string().optional(),
            width_inches: z.number().min(4).max(40).default(20.0),
            height_inches: z.number().min(3).max(30).default(11.25),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_generate_from_outline");
            await reportProgress(ctx, 1, 3, "Validating outline and palette tokens...");
            const targetPath = resolvePresentationPath(args.presentation_path);
            const style = args.style_id ? getDesignStyle(args.style_id) : undefined;
            const palette = getTastePalette(args.palette_id || style?.recommendedPaletteId || DEFAULT_PALETTE_ID);
            await reportProgress(ctx, 2, 3, `Rendering ${args.slides.length} slide(s) via OOXML pipeline...`);
            const res = await runPythonEngine("run_pipeline", {
                presentationPath: targetPath,
                slides: args.slides,
                palette,
                widthInches: args.width_inches,
                heightInches: args.height_inches,
                ...(style ? { typography: { titleFont: style.titleFont, bodyFont: style.bodyFont, monoFont: style.monoFont } } : {}),
            }, { signal: ctx?.mcpReq?.signal });
            await reportProgress(ctx, 3, 3, "Presentation outline rendered and validated.");
            return structuredSuccess({ status: "SUCCESS", ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_OUTLINE_ERROR", err.message || String(err));
        }
    });
    // 11. presentation_generate_from_dataset
    server.registerTool("presentation_generate_from_dataset", {
        title: "Generate Data Science Deck from Dataset",
        description: "Build a multi-slide Data Science deck from CSV, JSON, XLSX, Parquet, or Markdown read-only.",
        inputSchema: z.object({
            data_source: z.string().min(1),
            presentation_path: z.string().min(1),
            locale: z.enum(["en", "vi"]).default("en"),
            style_id: z.string().optional(),
            palette_id: z.string().optional(),
            source_label: z.string().optional(),
            units: z.record(z.string(), z.string()).optional(),
            target_column: z.string().optional(),
            prediction_column: z.string().optional(),
            score_column: z.string().optional(),
            date_column: z.string().optional(),
            x_column: z.string().optional(),
            y_column: z.string().optional(),
            title: z.string().optional(),
            presenter: z.string().optional(),
            max_slides: z.number().int().min(1).max(60).optional(),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_generate_from_dataset");
            await reportProgress(ctx, 1, 3, "Loading dataset read-only...");
            const targetPath = resolvePresentationPath(args.presentation_path);
            const style = args.style_id ? getDesignStyle(args.style_id) : undefined;
            const palette = getTastePalette(args.palette_id || style?.recommendedPaletteId || DEFAULT_PALETTE_ID);
            const chartDir = getArtifactDirectory(`ds_p7_${Date.now()}`);
            await reportProgress(ctx, 2, 3, "Computing statistics, plots, and building slides...");
            const res = await runPythonEngine("generate_datascience_deck", {
                presentationPath: targetPath,
                dataSource: args.data_source,
                locale: args.locale,
                sourceLabel: args.source_label,
                units: args.units,
                targetColumn: args.target_column,
                predictionColumn: args.prediction_column,
                scoreColumn: args.score_column,
                dateColumn: args.date_column,
                xColumn: args.x_column,
                yColumn: args.y_column,
                title: args.title,
                presenter: resolvePresenter(args.presenter),
                palette,
                maxSlides: args.max_slides,
                chartDir,
            }, { signal: ctx?.mcpReq?.signal });
            await reportProgress(ctx, 3, 3, "Data Science presentation completed.");
            return structuredSuccess({ status: "SUCCESS", ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_DATASET_ERROR", err.message || String(err));
        }
    });
    // 12. presentation_render_preview
    server.registerTool("presentation_render_preview", {
        title: "Render Slide Preview PNG",
        description: "Render slide to PNG with 10-check QA; returns file path by default (base64 only if requested).",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            slide_number: z.number().int().min(1).default(1),
            output_path: z.string().optional(),
            width: z.number().int().min(320).max(3840).default(1280),
            height: z.number().int().min(180).max(2160).default(720),
            auto_repair: z.boolean().default(false),
            include_base64: z.boolean().default(false).describe("Opt-in base64 encoding; disabled by default to save tokens"),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_render_preview");
            await reportProgress(ctx, 1, 2, `Rendering slide ${args.slide_number}...`);
            const targetPath = resolvePresentationPath(args.presentation_path);
            const outPng = args.output_path ||
                path.join(getArtifactDirectory(), `${path.basename(targetPath, ".pptx")}_preview_${args.slide_number}.png`);
            const fb = await runPythonEngine("visual_qa_render", {
                presentationPath: targetPath,
                slideNumber: args.slide_number,
                outputPath: outPng,
                width: args.width,
                height: args.height,
                autoRepair: args.auto_repair,
                maxRounds: 3,
            }, { signal: ctx?.mcpReq?.signal });
            let base64Png;
            if (args.include_base64 && fb.outputPath) {
                const buf = await fs.readFile(String(fb.outputPath));
                base64Png = buf.toString("base64");
            }
            await reportProgress(ctx, 2, 2, "Preview rendered and QA verified.");
            return structuredSuccess({
                status: fb.ok ? "SUCCESS" : "QUALITY_WARNINGS",
                ...fb,
                ...(base64Png ? { base64Png } : {}),
            });
        }
        catch (err) {
            return structuredError("PRESENTATION_PREVIEW_ERROR", err.message || String(err));
        }
    });
    // 13. presentation_validate
    server.registerTool("presentation_validate", {
        title: "Validate Presentation Deck",
        description: "Audit slide typography, slop, geometry bounds, and shape collisions across the deck.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            min_body_font_pt: z.number().min(8).max(36).default(10.5),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: true, idempotentHint: true },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_validate");
            const targetPath = resolvePresentationPath(args.presentation_path);
            const res = await runPythonEngine("presentation_validate", { presentationPath: targetPath, minBodyFontPt: args.min_body_font_pt }, { signal: ctx?.mcpReq?.signal });
            return structuredSuccess({ status: res.ok ? "PASSED" : "NEEDS_ATTENTION", ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_VALIDATE_ERROR", err.message || String(err));
        }
    });
    // 14. presentation_export
    server.registerTool("presentation_export", {
        title: "Export Presentation",
        description: "Export local PPTX to PDF, per-slide PNGs (+ contact sheet), or verified PPTX copy.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            format: z.enum(["pdf", "png_all", "pptx"]).default("pdf"),
            output_path: z.string().min(1).describe("Target file path (.pdf/.pptx) or output directory (for png_all)"),
            contact_sheet_path: z.string().optional(),
            width: z.number().int().default(1280),
            height: z.number().int().default(720),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_export");
            await reportProgress(ctx, 1, 2, `Exporting deck as ${args.format}...`);
            const srcPath = resolvePresentationPath(args.presentation_path);
            const resolvedOut = path.resolve(args.output_path);
            if (args.format === "pptx") {
                const res = await runPythonEngine("presentation_export_pptx", { presentationPath: srcPath, outputPath: resolvedOut }, { signal: ctx?.mcpReq?.signal });
                await reportProgress(ctx, 2, 2, "PPTX exported.");
                return structuredSuccess({ status: "SUCCESS", ...res });
            }
            const outDir = args.format === "pdf" ? path.dirname(resolvedOut) : resolvedOut;
            const pdfPath = args.format === "pdf" ? resolvedOut : undefined;
            const res = await slideEngine.renderAllSlides({
                presentationPath: srcPath,
                outputDir: outDir,
                pdfPath,
                contactSheetPath: args.contact_sheet_path ? path.resolve(args.contact_sheet_path) : undefined,
                width: args.width,
                height: args.height,
            });
            await reportProgress(ctx, 2, 2, "Export finished.");
            return structuredSuccess({ status: "SUCCESS", format: args.format, ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_EXPORT_ERROR", err.message || String(err));
        }
    });
    // 15. presentation_backup
    server.registerTool("presentation_backup", {
        title: "Backup Presentation",
        description: "Create a SHA-256 verified backup snapshot of a PPTX file.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            backup_path: z.string().optional(),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_backup");
            const srcPath = resolvePresentationPath(args.presentation_path);
            const res = await runPythonEngine("presentation_backup", {
                presentationPath: srcPath,
                ...(args.backup_path ? { backupPath: path.resolve(args.backup_path) } : {}),
            }, { signal: ctx?.mcpReq?.signal });
            return structuredSuccess({ status: "SUCCESS", ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_BACKUP_ERROR", err.message || String(err));
        }
    });
    // 16. presentation_restore
    server.registerTool("presentation_restore", {
        title: "Restore Presentation Backup",
        description: "Restore a presentation atomically from a verified .pptx backup file.",
        inputSchema: z.object({
            presentation_path: z.string().min(1),
            backup_path: z.string().min(1),
        }),
        outputSchema: STANDARD_OUTPUT_SCHEMA,
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    }, async (args, ctx) => {
        try {
            assertNotCancelled(ctx, "presentation_restore");
            const targetPath = resolvePresentationPath(args.presentation_path);
            const bkpPath = path.resolve(args.backup_path);
            const res = await runPythonEngine("restore_backup", { presentationPath: targetPath, backupPath: bkpPath }, { signal: ctx?.mcpReq?.signal });
            return structuredSuccess({ status: "SUCCESS", ...res });
        }
        catch (err) {
            return structuredError("PRESENTATION_RESTORE_ERROR", err.message || String(err));
        }
    });
}
//# sourceMappingURL=presentation-tools.js.map