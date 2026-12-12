export const CANVA_API_BASE_URL = "https://api.canva.com/rest/v1";
export const DEFAULT_THEME = {
    primaryColor: "#153898",
    secondaryColor: "#0284C7",
    accentColor: "#D97706",
    backgroundColor: "#F8FAFC",
    textColor: "#0F172A",
    titleFont: "Calibri",
    bodyFont: "Calibri",
    presenterFont: "Calibri",
};
export const SLIDE_DIMENSIONS = {
    widthInches: 20.0,
    heightInches: 11.25,
    widthPixels: 1920,
    heightPixels: 1080,
};
// Optional environment overrides — never hardcoded to personal local paths or identities.
export const DEFAULT_PRESENTATION_PATH = process.env.DEFAULT_PRESENTATION_PATH || "";
export const DEFAULT_PRESENTER = process.env.DEFAULT_PRESENTER || "";
// ========================================================
// Security & Runtime Guardrails
// ========================================================
export const CANVA_MCP_EXECUTION_MODE = process.env.CANVA_MCP_EXECUTION_MODE || "declarative_json_only";
export const CANVA_MCP_FORCE_COMMENT_PREVIEW = process.env.CANVA_MCP_FORCE_COMMENT_PREVIEW !== "false"; // Default: true
export const CANVA_MCP_TMP_TTL_SECONDS = parseInt(process.env.CANVA_MCP_TMP_TTL_SECONDS || "900", 10);
export const CANVA_MCP_MAX_WORKSPACE_MB = parseInt(process.env.CANVA_MCP_MAX_WORKSPACE_MB || "50", 10);
export const CANVA_MCP_ALLOWED_WORKSPACES = (process.env.CANVA_MCP_ALLOWED_WORKSPACES || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
//# sourceMappingURL=constants.js.map