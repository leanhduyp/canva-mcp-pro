import * as z from "zod/v4";
export interface McpToolContext {
    mcpReq?: {
        _meta?: {
            progressToken?: string | number;
        };
        signal?: AbortSignal;
        notify?: (notification: {
            method: string;
            params?: Record<string, unknown>;
        }) => Promise<void>;
    };
}
/**
 * Emit MCP progress notification when the client supplied a progressToken.
 */
export declare function reportProgress(ctx: McpToolContext | undefined, progress: number, total: number, message?: string): Promise<void>;
export declare function assertNotCancelled(ctx: McpToolContext | undefined, label?: string): void;
/**
 * Flexible structured output base schema compatible with MCP 2026-07-28 structuredContent validation.
 */
export declare const STANDARD_OUTPUT_SCHEMA: z.ZodObject<{
    status: z.ZodString;
}, z.core.$loose>;
export declare function structuredSuccess<T extends Record<string, unknown>>(payload: T): {
    content: {
        type: "text";
        text: string;
    }[];
    structuredContent: T;
};
export declare function structuredError(errorCode: string, message: string, details?: Record<string, unknown>): {
    isError: boolean;
    content: {
        type: "text";
        text: string;
    }[];
};
