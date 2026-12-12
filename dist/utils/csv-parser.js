/**
 * RFC-4180 compliant CSV/TSV parser preserving quoted commas, escaped quotes (""),
 * embedded newlines, and numeric precision (never coerces 0 or false into missing values).
 */
/**
 * Auto-detect delimiter from the first unquoted line among ',', ';', or '\t'.
 */
export function detectDelimiter(text) {
    let inQuotes = false;
    let firstLine = "";
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === '"') {
            inQuotes = !inQuotes;
        }
        else if ((ch === "\n" || ch === "\r") && !inQuotes) {
            break;
        }
        firstLine += ch;
    }
    let commas = 0;
    let semis = 0;
    let tabs = 0;
    inQuotes = false;
    for (let i = 0; i < firstLine.length; i++) {
        const ch = firstLine[i];
        if (ch === '"')
            inQuotes = !inQuotes;
        else if (!inQuotes) {
            if (ch === ",")
                commas++;
            else if (ch === ";")
                semis++;
            else if (ch === "\t")
                tabs++;
        }
    }
    if (tabs >= commas && tabs >= semis && tabs > 0)
        return "\t";
    if (semis > commas)
        return ";";
    return ",";
}
/**
 * Parse CSV/TSV content handling quoted commas, escaped quotes, and CRLF/LF line endings.
 */
export function parseCsvTable(raw, explicitDelimiter) {
    const clean = raw.replace(/^\uFEFF/, "").trim();
    if (!clean) {
        throw new Error("CSV input is empty.");
    }
    const delimiter = explicitDelimiter || detectDelimiter(clean);
    const matrix = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        if (inQuotes) {
            if (ch === '"') {
                if (clean[i + 1] === '"') {
                    field += '"';
                    i++;
                }
                else {
                    inQuotes = false;
                }
            }
            else {
                field += ch;
            }
        }
        else {
            if (ch === '"') {
                inQuotes = true;
            }
            else if (ch === delimiter) {
                row.push(field.trim());
                field = "";
            }
            else if (ch === "\r") {
                if (clean[i + 1] === "\n")
                    i++;
                row.push(field.trim());
                if (row.some((c) => c !== "")) {
                    matrix.push(row);
                }
                row = [];
                field = "";
            }
            else if (ch === "\n") {
                row.push(field.trim());
                if (row.some((c) => c !== "")) {
                    matrix.push(row);
                }
                row = [];
                field = "";
            }
            else {
                field += ch;
            }
        }
    }
    if (inQuotes) {
        throw new Error("Malformed CSV: unterminated quoted field.");
    }
    row.push(field.trim());
    if (row.some((c) => c !== "")) {
        matrix.push(row);
    }
    if (matrix.length < 2) {
        throw new Error("CSV data must include at least a header row and one data row.");
    }
    const headers = matrix[0].map((h) => h.trim());
    const rows = matrix.slice(1);
    const records = rows.map((r) => {
        const obj = {};
        headers.forEach((h, idx) => {
            obj[h] = r[idx] ?? "";
        });
        return obj;
    });
    return { headers, rows, records, delimiter };
}
/**
 * Format a user-provided value faithfully without altering 0, false, or negative numbers.
 */
export function formatScalarValue(value) {
    if (value === null || value === undefined)
        return undefined;
    if (typeof value === "boolean")
        return value ? "true" : "false";
    if (typeof value === "number") {
        return Number.isFinite(value) ? String(value) : undefined;
    }
    const str = String(value).trim();
    return str === "" ? undefined : str;
}
//# sourceMappingURL=csv-parser.js.map