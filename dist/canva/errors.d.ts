/**
 * Structured Canva Connect API, OAuth, and Capability Errors.
 */
export type CanvaErrorCode = "AUTH_REQUIRED" | "TOKEN_EXPIRED" | "INVALID_TOKEN" | "MISSING_SCOPE" | "OAUTH_ERROR" | "OAUTH_STATE_MISMATCH" | "RATE_LIMITED" | "NOT_FOUND" | "BAD_REQUEST" | "FORBIDDEN" | "TIMEOUT" | "CANCELLED" | "JOB_FAILED" | "UNSUPPORTED_CAPABILITY" | "CANVA_API_ERROR";
export declare class CanvaError extends Error {
    readonly code: CanvaErrorCode;
    readonly httpStatus?: number;
    readonly apiCode?: string;
    readonly details?: Record<string, unknown>;
    constructor(code: CanvaErrorCode, message: string, options?: {
        httpStatus?: number;
        apiCode?: string;
        details?: Record<string, unknown>;
        cause?: unknown;
    });
    toJSON(): {
        errorCode: CanvaErrorCode;
        message: string;
        httpStatus: number | null;
        apiCode: string | null;
        details: Record<string, unknown> | null;
    };
}
export declare class CanvaAuthRequiredError extends CanvaError {
    constructor(message?: string);
}
export declare class CanvaUnsupportedCapabilityError extends CanvaError {
    constructor(capability: string, explanation: string);
}
