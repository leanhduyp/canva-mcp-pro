# Canva Connect REST API Setup (`docs/CANVA_SETUP.md`)

> **Important Scope Note:** Local PowerPoint generation, Data Science analysis, Visual QA, and all `presentation_*` tools work **100% offline** with zero Canva credentials. Configure Canva OAuth only if you need cloud design reads, PPTX imports (`POST /v1/imports`), exports, asset uploads, or comment reads/replies.

---

## 1. Authentication Method (OAuth 2.0 + PKCE `S256`)

Canva Connect REST API v1 uses OAuth 2.0 Authorization Code flow with PKCE (`S256`), CSRF `state`, refresh token rotation (Canva refresh tokens are single-use), and revocation:

- **Authorization URL:** `https://www.canva.com/api/oauth/authorize`
- **Token Exchange & Refresh:** `https://api.canva.com/rest/v1/oauth/token`
- **Revocation:** `https://api.canva.com/rest/v1/oauth/revoke`
- **Introspection:** `https://api.canva.com/rest/v1/oauth/introspect`

### Configuration Steps
1. Create a Canva Connect integration at https://www.canva.dev/ and register redirect URI `http://127.0.0.1:3849/oauth/callback` (or custom `CANVA_REDIRECT_URI`).
2. Configure scopes needed by your workflows (for example: `design:meta:read`, `design:content:read`, `design:content:write`, `asset:read`, `asset:write`, `folder:read`, `folder:write`, `comment:read`, `comment:write`, `brandtemplate:meta:read`, `brandtemplate:content:read`).
3. Set environment variables (do **not** commit `.env`):
   ```env
   CANVA_CLIENT_ID=your_client_id
   CANVA_CLIENT_SECRET=your_client_secret
   CANVA_REDIRECT_URI=http://127.0.0.1:3849/oauth/callback
   ```
   Or supply a pre-issued token via `CANVA_ACCESS_TOKEN`.
4. Tokens managed via `CanvaOAuthManager` are stored encrypted with AES-256-GCM under `~/.canva-mcp-pro/` (`0600` permissions on POSIX) and rotated under an in-process refresh mutex.

---

## 2. Verified API Endpoints vs. Unsupported Operations

Every HTTP contract in `src/canva/live-client.ts` aligns with the official Canva Connect REST API v1 OpenAPI schema (`api.yml`), respecting `Retry-After` on HTTP 429, pagination (`continuation`), async job polling, and `AbortSignal` cancellation:

| Operation | Status | Canva Endpoint |
| :--- | :--- | :--- |
| Import PPTX as **new** Canva design | Supported | `POST /v1/imports` + `GET /v1/imports/{jobId}` |
| Export Canva design (PDF/PPTX/PNG/JPG) | Supported | `POST /v1/exports` + `GET /v1/exports/{exportId}` |
| Read design & pages metadata | Supported | `GET /v1/designs`, `GET /v1/designs/{id}`, `GET /v1/designs/{id}/pages` |
| Asset uploads (binary & URL) | Supported | `POST /v1/asset-uploads`, `POST /v1/url-asset-uploads` |
| Folders CRUD & item moves | Supported | `GET/PATCH/DELETE /v1/folders/{id}`, `POST /v1/folders/move` |
| Brand Templates & Autofill | Plan-gated (Enterprise/Teams) | `GET /v1/brand-templates*`, `POST /v1/autofills` |
| Comment Thread & Replies | Requires explicit `thread_id` | `GET/POST /v1/designs/{id}/comments/{threadId}` & `/replies` |
| Edit slides in-place (`update_existing`) / Two-way sync | **Not Supported** | Not provided in Canva API v1 -> `UNSUPPORTED_CAPABILITY` |
| Read Brand Kit colors (`canva_sync_brand_kit`) | **Not Supported** | `/v1/brand-kits` does not exist -> `UNSUPPORTED_CAPABILITY` |

---

## 3. Testing Verification Status

- Contract behavior (PKCE S256, `state` verification, refresh mutex, 429 `Retry-After`, 401 refresh-retry, pagination, async job polling, revocation, deduplication, and cancellation) has been verified in CI using `vitest` (`tests/phase2-canva.test.ts` & `tests/phase9-comprehensive.test.ts`) against official-schema mock HTTP responses.
- Live calls against production `api.canva.com` with a real paid/developer Canva account have **not** been executed in this automated test environment because user OAuth credentials are not provisioned here.
