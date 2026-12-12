import * as z from "zod/v4";

export interface McpToolContext {
  mcpReq?: {
    _meta?: {
      progressToken?: string | number;
    };
    signal?: AbortSignal;
    notify?: (notification: { method: string; params?: Record<string, unknown> }) => Promise<void>;
  };
}

/**
 * Emit MCP progress notification when the client supplied a progressToken.
 */
export async function reportProgress(
  ctx: McpToolContext | undefined,
  progress: number,
  total: number,
  message?: string
): Promise<void> {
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
  } catch {
    // Non-fatal if client transport ignores progress notifications.
  }
}

export function assertNotCancelled(ctx: McpToolContext | undefined, label = "Operation"): void {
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

export function structuredSuccess<T extends Record<string, unknown>>(payload: T) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
    structuredContent: payload,
  };
}

export function structuredError(errorCode: string, message: string, details?: Record<string, unknown>) {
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
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}
