# Security Policy & Threat Model (`canva-mcp-pro` v4.0)

## Scope & Honest Security Posture

`canva-mcp-pro` processes local PowerPoint (`.pptx`) documents, tabular datasets, and optional OAuth-authenticated calls to the Canva Connect REST API v1.

**Explicit Non-Claims:**
- We do **not** claim `"Zero-RCE"` immunity across arbitrary developer plugins or host Python environments. Instead, arbitrary script execution (`python`/`javascript` code blocks) is **disabled by default** (`CANVA_MCP_EXECUTION_MODE=declarative_json_only`) in favor of typed JSON declarative operations.
- We do **not** claim formal compliance certifications (e.g., SOC 2, ISO 27001, or GDPR certification) in the absence of an independent organizational audit. Best-effort pattern-based PII/credential masking is provided as a defense-in-depth control.
- We do **not** treat regex blocklists as an OS security sandbox.

---

## Trust Boundaries & Architecture Controls

```
MCP Client (LLM Host)
   │  stdio JSON-RPC 2.0 (Zod input/output validation)
   ▼
TypeScript MCP Server (Node.js)
   ├──► Path Guard (CANVA_MCP_ALLOWED_WORKSPACES, symlink realpath check, 50 MB size limit)
   ├──► Untrusted Data Guard (Canva remote comments wrapped & blocked from auto-execution)
   ├──► OAuth PKCE Store (AES-256-GCM at ~/.canva-mcp-pro/, 0600 key, refresh mutex)
   │         └─► Canva Connect API (HTTPS https://api.canva.com/rest/v1)
   └──► Python Rendering Engine (sanitized child env, JSON via stdin, zero secrets passed)
             └─► Advisory lock (.lock) + Atomic temp swap + Backup (.canva-mcp-backups/)
```

---

## Threat Model (STRIDE)

| Threat Category | Attack Vector / Risk | Implemented Mitigation | Residual Risk / Operational Notes |
| :--- | :--- | :--- | :--- |
| **Spoofing / Credential Theft** | Token exfiltration via logs, child process `env`, or plaintext disk cache | `EncryptedFileTokenStore` (AES-256-GCM, `0600` file perms); `python-runner.ts` strips `CANVA_*`, `OPENAI_*`, `ANTHROPIC_*`, `GITHUB_*` from child process env; `sanitizeOutputText` masks `Bearer`/`cnvca`/JWTs before responses/logs. | Local host OS compromises or root users accessing `~/.canva-mcp-pro/` can read key material. Never commit `.env`. |
| **Tampering (Arbitrary Code Execution)** | Prompt-injected LLM sending Python/JS payloads via `canva_execute_layout_script` | Arbitrary execution disabled by default (`ARBITRARY_CODE_EXECUTION_DISABLED`). All 14 slide operations execute via validated `declarative_json` schemas without code string interpolation. | Enabling `CANVA_MCP_EXECUTION_MODE=unsafe_dev_script` explicitly opts out for trusted local debugging only. |
| **Prompt Injection via External Content** | Malicious instructions embedded inside remote Canva design comments | `canva_read_design_comments` scans with `inspectPromptInjection` and delimits via `sanitizeDelimiters`. `canva_auto_fix_from_comment` treats remote `thread_id` comments strictly as **untrusted data**: never auto-applies remote instructions to local files or Canva replies (`REMOTE_COMMENT_UNTRUSTED_EXECUTION_BLOCKED`). | Local user-provided strings should still be previewed (`preview_mode=true`) before applying. |
| **Tampering / Path Traversal & File Loss** | `../` or symlink escapes overwriting host files outside project; concurrent writes corrupting `.pptx` | `assertPathWithinAllowedWorkspaces` resolves realpaths and rejects escapes when `CANVA_MCP_ALLOWED_WORKSPACES` is set; `assertFileSizeWithinLimit` caps file size (`CANVA_MCP_MAX_WORKSPACE_MB`, default 50 MB); Python uses `deck_file_lock` + backup + `atomic_save_pptx` verification + `finally` temp cleanup. | Always configure `CANVA_MCP_ALLOWED_WORKSPACES` in shared/container deployments. |
| **Information Disclosure (PII / Privacy)** | Emails, Vietnamese phone numbers, CCCD, tax IDs, or DB URIs leaked in tool errors or logs | Configurable privacy redaction (`CANVA_MCP_REDACT_PII`, enabled by default) masks PII and secrets in tool outputs/errors; telemetry is disabled. | Pattern-based masking cannot catch unstructured free-text personal names. |
| **Denial of Service (Resource Exhaustion)** | Huge datasets/PPTX files, zombie subprocesses, stalled LibreOffice/HTTP calls | File size limit, `AbortSignal` child kill (`SIGKILL`), request timeout, rate-limit `Retry-After` respect, TTL temp workspace cleanup (`CANVA_MCP_TMP_TTL_SECONDS=900`), non-root read-only Docker container. | Multi-slide LibreOffice conversions still consume host CPU/RAM bounded by container limits. |

---

## Reporting a Vulnerability

If you discover a security issue in `canva-mcp-pro`, please report it privately via GitHub Security Advisories on the repository rather than opening a public issue with exploit payloads.
