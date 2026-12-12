/**
 * RFC-4180 compliant CSV/TSV parser preserving quoted commas, escaped quotes (""),
 * embedded newlines, and numeric precision (never coerces 0 or false into missing values).
 */
export interface ParsedTable {
    headers: string[];
    rows: string[][];
    records: Array<Record<string, string>>;
    delimiter: string;
}
/**
 * Auto-detect delimiter from the first unquoted line among ',', ';', or '\t'.
 */
export declare function detectDelimiter(text: string): string;
/**
 * Parse CSV/TSV content handling quoted commas, escaped quotes, and CRLF/LF line endings.
 */
export declare function parseCsvTable(raw: string, explicitDelimiter?: string): ParsedTable;
/**
 * Format a user-provided value faithfully without altering 0, false, or negative numbers.
 */
export declare function formatScalarValue(value: unknown): string | undefined;
