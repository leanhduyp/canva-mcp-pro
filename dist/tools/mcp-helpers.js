import * as z from "zod/v4";
/**
 * Emit MCP progress notification when the client supplied a progressToken.
 */
export async function reportProgress(ctx, progress, total, message) {
    const token = ctx?.mcpReq?._meta?.progressToken;
    if (token === undefined || typeof ctx?.mcpReq?.notify !== "function") {
        return;
    }
    try {
        await ctx.mcpReq.notify({
            method: "notifications/progress",
            params: {
                progressToken: token,
                progress,
                total,
                ...(message ? { message } : {}),
            },
        });
    }
    catch {
        // Non-fatal if client transport ignores progress notifications.
    }
}
export function assertNotCancelled(ctx, label = "Operation") {
    if (ctx?.mcpReq?.signal?.aborted) {
        throw new Error(`CANCELLED: ${label} was cancelled by client.`);
    }
}
/**
 * Flexible structured output base schema compatible with MCP 2026-07-28 structuredContent validation.
 */
export const STANDARD_OUTPUT_SCHEMA = z
    .object({
    status: z.string(),
})
    .loose();
export function structuredSuccess(payload) {
    return {
        content: [
            {
                type: "text",
                text: JSON.stringify(payload, null, 2),
            },
        ],
        structuredContent: payload,
    };
}
export function structuredError(errorCode, message, details) {
    const payload = {
        status: errorCode === "AUTH_REQUIRED" || errorCode === "UNSUPPORTED_CAPABILITY" ? errorCode : "ERROR",
        errorCode,
        message,
        ...(details ? { details } : {}),
    };
    return {
        isError: true,
        content: [
            {
                type: "text",
                text: JSON.stringify(payload, null, 2),
            },
        ],
    };
}
//# sourceMappingURL=mcp-helpers.js.map