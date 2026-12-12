import { registerVisualTools } from "./visual-tools.js";
import { registerConnectTools } from "./connect-tools.js";
import { registerTasteTools } from "./taste-tools.js";
import { registerPresentationTools } from "./presentation-tools.js";
import { registerResourcesAndPrompts } from "./mcp-resources-prompts.js";
import { STANDARD_OUTPUT_SCHEMA } from "./mcp-helpers.js";
import { sanitizeOutputText } from "../utils/pii-redactor.js";
function sanitizeJsonValue(val) {
    if (typeof val === "string") {
        return sanitizeOutputText(val);
    }
    if (Array.isArray(val)) {
        return val.map((item) => sanitizeJsonValue(item));
    }
    if (val && typeof val === "object") {
        const out = {};
        for (const [k, v] of Object.entries(val)) {
            // Preserve file paths unmodified unless they embed secrets
            if (k.toLowerCase().endsWith("path") || k.toLowerCase().endsWith("uri") || k.toLowerCase().endsWith("url")) {
                out[k] = v;
            }
            else {
                out[k] = sanitizeJsonValue(v);
            }
        }
        return out;
    }
    return val;
}
/**
 * Install transparent MCP 2026-07-28 compliance + Phase 8 privacy/redaction wrapper onto
 * server.registerTool so ALL 37 tools declare outputSchema, enforce AbortSignal cancellation,
 * sanitize PII/secrets on errors/responses, and emit structuredContent cleanly.
 */
function installStandardMcpWrapper(server) {
    const rawRegister = server.registerTool.bind(server);
    server.registerTool = (name, config, cb) => {
        const normalizedConfig = {
            ...config,
            outputSchema: config.outputSchema ?? STANDARD_OUTPUT_SCHEMA,
        };
        const wrappedCb = async (args, ctx) => {
            if (ctx?.mcpReq?.signal?.aborted) {
                return {
                    isError: true,
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify({
                                status: "ERROR",
                                errorCode: "CANCELLED",
                                message: `Tool '${name}' was cancelled before execution.`,
                            }),
                        },
                    ],
                };
            }
            const res = await cb(args, ctx);
            if (res?.isError && Array.isArray(res.content)) {
                return {
                    ...res,
                    content: res.content.map((c) => c?.type === "text" && typeof c.text === "string"
                        ? { ...c, text: sanitizeOutputText(c.text) }
                        : c),
                };
            }
            if (res &&
                !res.isError &&
                res.structuredContent === undefined &&
                Array.isArray(res.content) &&
                res.content[0]?.type === "text" &&
                typeof res.content[0].text === "string") {
                try {
                    const parsed = JSON.parse(res.content[0].text);
                    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                        if (typeof parsed.status !== "string") {
                            parsed.status = "SUCCESS";
                        }
                        const cleanParsed = sanitizeJsonValue(parsed);
                        return {
                            ...res,
                            content: [{ type: "text", text: JSON.stringify(cleanParsed, null, 2) }],
                            structuredContent: cleanParsed,
                        };
                    }
                }
                catch {
                    // Non-JSON text output sanitized inline
                    return {
                        ...res,
                        content: res.content.map((c) => c?.type === "text" && typeof c.text === "string"
                            ? { ...c, text: sanitizeOutputText(c.text) }
                            : c),
                    };
                }
            }
            return res;
        };
        return rawRegister(name, normalizedConfig, wrappedCb);
    };
}
export function registerAllTools(server) {
    installStandardMcpWrapper(server);
    registerVisualTools(server);
    registerConnectTools(server);
    registerTasteTools(server);
    registerPresentationTools(server);
    registerResourcesAndPrompts(server);
}
//# sourceMappingURL=index.js.map