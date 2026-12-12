import * as z from "zod/v4";
import { listDesignStyles } from "../design/styles.js";
import { listTastePalettes } from "../taste/palettes.js";
import { CANVA_API_BASE_URL } from "../constants.js";
const CANONICAL_25_LAYOUT_NAMES = [
    "cover",
    "table_of_contents",
    "section_divider",
    "kpi_dashboard",
    "card_comparison",
    "split_architecture",
    "process_timeline",
    "swot_matrix",
    "team_grid",
    "native_chart",
    "confusion_matrix",
    "pipeline_flow",
    "problem_statement",
    "research_methodology",
    "dataset_overview",
    "exploratory_data_analysis",
    "model_comparison",
    "feature_importance",
    "results_and_discussion",
    "conclusion",
    "references",
    "image_and_caption",
    "full_width_image",
    "quote",
    "technical_architecture",
];
export function registerResourcesAndPrompts(server) {
    server.registerResource("palettes", "canva-mcp://palettes", {
        title: "Audited WCAG Color Palettes",
        description: "Active accessible Taste Palettes vetted for contrast and zero duplicates.",
        mimeType: "application/json",
    }, async (uri) => ({
        contents: [
            {
                uri: uri.href,
                text: JSON.stringify(listTastePalettes(), null, 2),
            },
        ],
    }));
    server.registerResource("design-styles", "canva-mcp://design-styles", {
        title: "13 Professional Design Styles",
        description: "Centralized design styles and typography/border/whitespace defaults.",
        mimeType: "application/json",
    }, async (uri) => ({
        contents: [
            {
                uri: uri.href,
                text: JSON.stringify(listDesignStyles(), null, 2),
            },
        ],
    }));
    server.registerResource("layouts", "canva-mcp://layouts", {
        title: "25 Distinct Presentation Layouts",
        description: "Canonical list of native OOXML presentation layout builders.",
        mimeType: "application/json",
    }, async (uri) => ({
        contents: [
            {
                uri: uri.href,
                text: JSON.stringify({ count: CANONICAL_25_LAYOUT_NAMES.length, layouts: CANONICAL_25_LAYOUT_NAMES }, null, 2),
            },
        ],
    }));
    server.registerResource("capabilities", "canva-mcp://capabilities", {
        title: "Server & Canva API Capabilities",
        description: "Honest capability matrix separating local OOXML support vs Canva Connect REST API v1 endpoints.",
        mimeType: "application/json",
    }, async (uri) => ({
        contents: [
            {
                uri: uri.href,
                text: JSON.stringify({
                    canvaApiBaseUrl: CANVA_API_BASE_URL,
                    supportedCloudOperations: [
                        "getDesign",
                        "getDesignPages",
                        "listDesigns",
                        "importDesignFile",
                        "exportDesign",
                        "uploadAssetFile",
                        "uploadAsset",
                        "foldersCrud",
                        "brandTemplatesAndAutofill",
                        "commentThreadByIdAndReplies",
                    ],
                    unsupportedCloudOperations: [
                        "getBrandKits (/v1/brand-kits unavailable in Connect API v1)",
                        "listAllDesignCommentThreads (requires thread_id)",
                        "inPlaceDesignEditing / bidirectionalSync",
                    ],
                    localOoxmlLayouts: 25,
                    supportedDatasetFormats: ["csv", "json", "xlsx", "parquet", "markdown"],
                }, null, 2),
            },
        ],
    }));
    server.registerPrompt("create_datascience_deck", {
        title: "Create Data Science Presentation",
        description: "Workflow prompt for building an honest, audited Data Science deck from a dataset.",
        argsSchema: z.object({
            dataset_path: z.string().describe("Path to CSV, JSON, XLSX, Parquet, or Markdown dataset"),
            output_pptx: z.string().describe("Destination .pptx file path"),
            locale: z.enum(["en", "vi"]).default("vi"),
        }),
    }, ({ dataset_path, output_pptx, locale }) => ({
        messages: [
            {
                role: "user",
                content: {
                    type: "text",
                    text: `Use presentation_generate_from_dataset on '${dataset_path}' -> '${output_pptx}' with locale='${locale}'. Preserve zeros, missing values, units, and source metadata; do not invent unobserved metrics or ROC curves; run presentation_validate afterward and inspect previews via presentation_render_preview.`,
                },
            },
        ],
    }));
    server.registerPrompt("review_presentation_quality", {
        title: "Audit & Visually Inspect Deck",
        description: "Workflow prompt for validating PPTX geometry, typography, and rendered previews.",
        argsSchema: z.object({
            presentation_path: z.string().describe("Path to .pptx deck to validate"),
        }),
    }, ({ presentation_path }) => ({
        messages: [
            {
                role: "user",
                content: {
                    type: "text",
                    text: `Run presentation_open and presentation_validate on '${presentation_path}'. For any flagged slides, call presentation_render_preview with auto_repair=true (max 3 rounds) and summarize remaining warnings clearly.`,
                },
            },
        ],
    }));
}
//# sourceMappingURL=mcp-resources-prompts.js.map