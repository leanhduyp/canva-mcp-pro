/**
 * Structured Canva Connect API, OAuth, and Capability Errors.
 */
export class CanvaError extends Error {
    code;
    httpStatus;
    apiCode;
    details;
    constructor(code, message, options = {}) {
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
    constructor(message = "Canva OAuth access token is required. Configure CANVA_ACCESS_TOKEN or authenticate via OAuth 2.0 PKCE.") {
        super("AUTH_REQUIRED", message, { httpStatus: 401 });
        this.name = "CanvaAuthRequiredError";
    }
}
export class CanvaUnsupportedCapabilityError extends CanvaError {
    constructor(capability, explanation) {
        super("UNSUPPORTED_CAPABILITY", `${capability}: ${explanation}`, {
            details: { capability, explanation },
        });
        this.name = "CanvaUnsupportedCapabilityError";
    }
}
//# sourceMappingURL=errors.js.map