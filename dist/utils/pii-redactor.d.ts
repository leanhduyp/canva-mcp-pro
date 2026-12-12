/**
 * Best-effort PII & secret pattern redaction helper for logs and MCP responses.
 * Masks common email addresses, Vietnamese phone numbers / CCCD / contextual MST IDs,
 * JWT/OAuth tokens, Canva credentials, cloud API keys, private IPs, and DB URIs.
 * Privacy toggle: controlled via CANVA_MCP_REDACT_PII (default: enabled).
 */
export interface RedactionResult {
    sanitized: string;
    redactionCount: number;
    details: {
        emailsRedacted: number;
        phonesRedacted: number;
        tokensRedacted: number;
        cccdRedacted: number;
        mstRedacted: number;
        infraRedacted: number;
    };
}
export declare function isPiiRedactionEnabled(): boolean;
export declare function redactEmail(email: string): string;
export declare function redactPhone(_phone: string): string;
export declare function redactPii(text: string): RedactionResult;
/**
 * Redact secrets (always) and PII (when CANVA_MCP_REDACT_PII !== "false") from strings.
 */
export declare function sanitizeOutputText(text: string): string;
