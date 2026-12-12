/**
 * Best-effort PII & secret pattern redaction helper for logs and MCP responses.
 * Masks common email addresses, Vietnamese phone numbers / CCCD / contextual MST IDs,
 * JWT/OAuth tokens, Canva credentials, cloud API keys, private IPs, and DB URIs.
 * Privacy toggle: controlled via CANVA_MCP_REDACT_PII (default: enabled).
 */
// 1. Email Regex
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
// 2. Vietnam Phone Numbers (+84, 84, or 0 + valid mobile prefix)
const VN_PHONE_REGEX = /(?:\+?84|0)(?:[\s.-]?(?:3[2-9]|5[25689]|7[06-9]|8[1-9]|9[0-46-9]))(?:[\s.-]?\d){7}\b/g;
// 3. Contextual Vietnam Tax ID (MST): preceded by MST/Tax labels or 10-digit + 3-digit branch suffix
const CONTEXTUAL_MST_REGEX = /(?:mã\s+số\s+thuế|mst|tax\s+code|tax\s+id)[:\s]*\b(\d{10}(?:-\d{3})?)\b/gi;
const BRANCHED_MST_REGEX = /\b\d{10}-\d{3}\b/g;
// 4. Vietnam Citizen Identity Card (CCCD): 12 continuous digits starting with 0
const CCCD_REGEX = /\b0\d{11}\b/g;
// 5. JWT Tokens
const JWT_REGEX = /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g;
// 6. API Keys, Canva OAuth Tokens, Authorization Headers, JSON token fields
const API_KEY_REGEX = /\b(?:sk-[A-Za-z0-9_-]{15,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{25,}|cnvca[A-Za-z0-9_-]{8,}|cnv[a-z_]{1,8}[A-Za-z0-9._-]{12,}|(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{12,})\b/g;
const JSON_SECRET_FIELD_REGEX = /("(?:access_token|refresh_token|client_secret|authorization|password|api_key)"\s*:\s*")([^"]+)(")/gi;
// 7. Internal IPv4 Addresses (RFC 1918 + loopback)
const INTERNAL_IP_REGEX = /\b(?:10(?:\.\d{1,3}){3}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|192\.168(?:\.\d{1,3}){2}|127\.0\.0\.1)\b/g;
// 8. Database Connection Strings
const CONNECTION_STRING_REGEX = /\b(?:postgres|postgresql|mongodb|mysql|redis):\/\/[^\s"'<>]+/gi;
export function isPiiRedactionEnabled() {
    return process.env.CANVA_MCP_REDACT_PII !== "false";
}
export function redactEmail(email) {
    const parts = email.split("@");
    if (parts.length !== 2)
        return "[REDACTED_EMAIL]";
    const [name, domain] = parts;
    if (name.length <= 2)
        return `*@${domain}`;
    return `${name[0]}***${name[name.length - 1]}@${domain}`;
}
export function redactPhone(_phone) {
    return "[REDACTED_PHONE_VN]";
}
export function redactPii(text) {
    if (!text) {
        return {
            sanitized: "",
            redactionCount: 0,
            details: {
                emailsRedacted: 0,
                phonesRedacted: 0,
                tokensRedacted: 0,
                cccdRedacted: 0,
                mstRedacted: 0,
                infraRedacted: 0,
            },
        };
    }
    let emailsRedacted = 0;
    let phonesRedacted = 0;
    let tokensRedacted = 0;
    let cccdRedacted = 0;
    let mstRedacted = 0;
    let infraRedacted = 0;
    let sanitized = text;
    sanitized = sanitized.replace(CONNECTION_STRING_REGEX, () => {
        infraRedacted++;
        return "[REDACTED_CONNECTION_STRING]";
    });
    sanitized = sanitized.replace(JSON_SECRET_FIELD_REGEX, (_m, p1, _secret, p3) => {
        tokensRedacted++;
        return `${p1}[REDACTED_SECRET]${p3}`;
    });
    sanitized = sanitized.replace(JWT_REGEX, () => {
        tokensRedacted++;
        return "[REDACTED_JWT_TOKEN]";
    });
    sanitized = sanitized.replace(API_KEY_REGEX, () => {
        tokensRedacted++;
        return "[REDACTED_SECRET_KEY]";
    });
    sanitized = sanitized.replace(INTERNAL_IP_REGEX, () => {
        infraRedacted++;
        return "[REDACTED_INTERNAL_IP]";
    });
    sanitized = sanitized.replace(EMAIL_REGEX, (match) => {
        emailsRedacted++;
        return redactEmail(match);
    });
    sanitized = sanitized.replace(CONTEXTUAL_MST_REGEX, (fullMatch, taxId) => {
        mstRedacted++;
        return fullMatch.replace(taxId, "[REDACTED_MST_VN]");
    });
    sanitized = sanitized.replace(BRANCHED_MST_REGEX, () => {
        mstRedacted++;
        return "[REDACTED_MST_VN]";
    });
    sanitized = sanitized.replace(VN_PHONE_REGEX, (match) => {
        phonesRedacted++;
        return redactPhone(match);
    });
    sanitized = sanitized.replace(CCCD_REGEX, () => {
        cccdRedacted++;
        return "[REDACTED_CCCD_VN]";
    });
    const redactionCount = emailsRedacted + phonesRedacted + tokensRedacted + cccdRedacted + mstRedacted + infraRedacted;
    return {
        sanitized,
        redactionCount,
        details: {
            emailsRedacted,
            phonesRedacted,
            tokensRedacted,
            cccdRedacted,
            mstRedacted,
            infraRedacted,
        },
    };
}
/**
 * Redact secrets (always) and PII (when CANVA_MCP_REDACT_PII !== "false") from strings.
 */
export function sanitizeOutputText(text) {
    if (!text)
        return text;
    if (!isPiiRedactionEnabled()) {
        // Still mask credentials/tokens even if general PII redaction is disabled
        return text
            .replace(JSON_SECRET_FIELD_REGEX, (_m, p1, _s, p3) => `${p1}[REDACTED_SECRET]${p3}`)
            .replace(JWT_REGEX, "[REDACTED_JWT_TOKEN]")
            .replace(API_KEY_REGEX, "[REDACTED_SECRET_KEY]");
    }
    return redactPii(text).sanitized;
}
//# sourceMappingURL=pii-redactor.js.map