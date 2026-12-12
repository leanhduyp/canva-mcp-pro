/**
 * Structured Canva Connect API, OAuth, and Capability Errors.
 */

export type CanvaErrorCode =
  | "AUTH_REQUIRED"
  | "TOKEN_EXPIRED"
  | "INVALID_TOKEN"
  | "MISSING_SCOPE"
  | "OAUTH_ERROR"
  | "OAUTH_STATE_MISMATCH"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "BAD_REQUEST"
  | "FORBIDDEN"
  | "TIMEOUT"
  | "CANCELLED"
  | "JOB_FAILED"
  | "UNSUPPORTED_CAPABILITY"
  | "CANVA_API_ERROR";

export class CanvaError extends Error {
  readonly code: CanvaErrorCode;
  readonly httpStatus?: number;
  readonly apiCode?: string;
  readonly details?: Record<string, unknown>;

  constructor(
    code: CanvaErrorCode,
    message: string,
    options: {
      httpStatus?: number;
      apiCode?: string;
      details?: Record<string, unknown>;
      cause?: unknown;
    } = {}
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "CanvaError";
    this.code = code;
    this.httpStatus = options.httpStatus;
    this.apiCode = options.apiCode;
    this.details = options.details;
  }

  toJSON() {
    return {
      errorCode: this.code,
      message: this.message,
      httpStatus: this.httpStatus ?? null,
      apiCode: this.apiCode ?? null,
      details: this.details ?? null,
    };
  }
}

export class CanvaAuthRequiredError extends CanvaError {
  constructor(
    message = "Canva OAuth access token is required. Configure CANVA_ACCESS_TOKEN or authenticate via OAuth 2.0 PKCE."
  ) {
    super("AUTH_REQUIRED", message, { httpStatus: 401 });
    this.name = "CanvaAuthRequiredError";
  }
}

export class CanvaUnsupportedCapabilityError extends CanvaError {
  constructor(capability: string, explanation: string) {
    super("UNSUPPORTED_CAPABILITY", `${capability}: ${explanation}`, {
      details: { capability, explanation },
    });
    this.name = "CanvaUnsupportedCapabilityError";
  }
}
