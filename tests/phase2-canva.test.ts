import crypto from "crypto";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { McpServer } from "@modelcontextprotocol/server";
import {
  CANVA_AUTHORIZE_ENDPOINT,
  CANVA_REVOKE_ENDPOINT,
  CANVA_TOKEN_ENDPOINT,
  CanvaAuthRequiredError,
  CanvaError,
  CanvaOAuthManager,
  CanvaUnsupportedCapabilityError,
  EncryptedFileTokenStore,
  LiveCanvaClient,
  MemoryTokenStore,
  MockCanvaClient,
} from "../src/canva/index.js";
import { registerConnectTools } from "../src/tools/connect-tools.js";
import { SlideEngine } from "../src/engine/slide-engine.js";

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
  });
}

describe("Phase 2 — Canva OAuth PKCE & Token Rotation", () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "canva-mcp-p2-auth-"));
  });

  afterAll(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("generates valid PKCE S256 URL, verifies CSRF state, and exchanges code", async () => {
    let tokenBodyReceived = "";
    let authHeaderReceived = "";
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === CANVA_TOKEN_ENDPOINT) {
        tokenBodyReceived = String(init?.body ?? "");
        authHeaderReceived = (init?.headers as Record<string, string>)?.Authorization ?? "";
        return jsonResponse({
          access_token: "cnv_at_live_1",
          refresh_token: "cnv_rt_1",
          token_type: "bearer",
          expires_in: 14400,
          scope: "design:meta:read design:content:read design:content:write",
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const storePath = path.join(tmpDir, "tokens.enc.json");
    const store = new EncryptedFileTokenStore({
      storePath,
      encryptionSecret: "test-master-secret-v4",
    });

    const oauth = new CanvaOAuthManager({
      clientId: "client_123",
      clientSecret: "secret_456",
      redirectUri: "http://127.0.0.1:4000/callback",
      tokenStore: store,
      fetchImpl: mockFetch,
    });

    const pkce = oauth.beginAuthorization({
      scopes: ["design:meta:read", "design:content:read", "design:content:write"],
    });
    const parsedUrl = new URL(pkce.authorizationUrl);
    expect(parsedUrl.origin + parsedUrl.pathname).toBe(CANVA_AUTHORIZE_ENDPOINT);
    expect(parsedUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(parsedUrl.searchParams.get("response_type")).toBe("code");
    expect(parsedUrl.searchParams.get("state")).toBe(pkce.state);

    const expectedChallenge = crypto
      .createHash("sha256")
      .update(pkce.codeVerifier)
      .digest("base64url");
    expect(pkce.codeChallenge).toBe(expectedChallenge);

    // Reject forged CSRF state
    await expect(
      oauth.completeAuthorization({ code: "auth_code_1", state: "forged_state" })
    ).rejects.toThrowError(/OAuth state verification failed|Unknown or expired OAuth state/);

    // Complete with matching state
    const record = await oauth.completeAuthorization({
      code: "auth_code_1",
      state: pkce.state,
    });
    expect(record.access_token).toBe("cnv_at_live_1");
    expect(record.refresh_token).toBe("cnv_rt_1");
    expect(authHeaderReceived).toMatch(/^Basic /);
    expect(tokenBodyReceived).toContain("grant_type=authorization_code");
    expect(tokenBodyReceived).toContain(`code_verifier=${encodeURIComponent(pkce.codeVerifier)}`);

    // Encrypted file on disk must NOT contain plaintext token
    const rawOnDisk = await fs.readFile(storePath, "utf-8");
    expect(rawOnDisk).not.toContain("cnv_at_live_1");
    expect(rawOnDisk).not.toContain("cnv_rt_1");
    const reloaded = await store.load();
    expect(reloaded?.access_token).toBe("cnv_at_live_1");
  });

  it("rotates single-use refresh tokens safely with concurrent mutex deduplication and logout revocation", async () => {
    let refreshCallCount = 0;
    let revokeCalledWith = "";

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === CANVA_TOKEN_ENDPOINT) {
        refreshCallCount++;
        await new Promise((r) => setTimeout(r, 25));
        return jsonResponse({
          access_token: `cnv_at_rotated_${refreshCallCount}`,
          refresh_token: `cnv_rt_rotated_${refreshCallCount}`,
          token_type: "bearer",
          expires_in: 14400,
          scope: "design:meta:read design:content:read",
        });
      }
      if (url === CANVA_REVOKE_ENDPOINT) {
        revokeCalledWith = String(init?.body ?? "");
        return jsonResponse({}, 200);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const store = new MemoryTokenStore({
      access_token: "cnv_at_expiring",
      refresh_token: "cnv_rt_initial",
      token_type: "bearer",
      expires_at: Date.now() + 1000, // Within 60s refresh margin
      scope: "design:meta:read design:content:read",
      obtained_at: Date.now() - 14_399_000,
    });

    const oauth = new CanvaOAuthManager({
      clientId: "client_123",
      clientSecret: "secret_456",
      tokenStore: store,
      fetchImpl: mockFetch,
      refreshMarginMs: 60_000,
    });

    // 5 concurrent callers -> only ONE refresh HTTP request must be sent
    const tokens = await Promise.all([
      oauth.getValidAccessToken(["design:meta:read"]),
      oauth.getValidAccessToken(["design:meta:read"]),
      oauth.getValidAccessToken(["design:content:read"]),
      oauth.getValidAccessToken(["design:meta:read"]),
      oauth.getValidAccessToken(["design:meta:read"]),
    ]);
    expect(refreshCallCount).toBe(1);
    expect(new Set(tokens)).toEqual(new Set(["cnv_at_rotated_1"]));

    // Scope validation check
    await expect(oauth.getValidAccessToken(["asset:write"])).rejects.toMatchObject({
      code: "MISSING_SCOPE",
    });

    // Logout revokes token remotely and clears local store
    const logoutRes = await oauth.logout();
    expect(logoutRes).toEqual({ revokedRemote: true, clearedLocal: true });
    expect(revokeCalledWith).toContain("token=cnv_rt_rotated_1");
    expect(await oauth.hasCredentials()).toBe(false);
  });
});

describe("Phase 2 — LiveCanvaClient Contract & Resilience", () => {
  let tmpDir: string;
  let validPptxPath: string;
  let badPptxPath: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "canva-mcp-p2-client-"));
    validPptxPath = path.join(tmpDir, "valid-deck.pptx");
    badPptxPath = path.join(tmpDir, "not-a-zip.pptx");

    const engine = new SlideEngine();
    await engine.buildCoverSlide({
      presentationPath: validPptxPath,
      slideNumber: 1,
      title: "Phase 2 Sync Verification",
      subtitle: "Valid OOXML Package",
    });
    await fs.writeFile(badPptxPath, "plain text invalid pptx", "utf-8");
  });

  afterAll(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("throws CanvaAuthRequiredError when unauthenticated", async () => {
    const oauth = new CanvaOAuthManager({
      clientId: "cid",
      clientSecret: "csec",
      tokenStore: new MemoryTokenStore(null),
      accessToken: "",
    });
    const client = new LiveCanvaClient({ oauthManager: oauth });
    await expect(client.getDesign("DA_123")).rejects.toBeInstanceOf(CanvaAuthRequiredError);
  });

  it("covers official endpoints, pagination, 429 Retry-After, 401 refresh-retry, polling, dedup, and cancellation", async () => {
    let tokenCounter = 1;
    let getDesignCalls = 0;
    let exportPollCalls = 0;
    let rateLimitHits = 0;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = new URL(String(input));
      const method = init?.method ?? "GET";

      if (String(input) === CANVA_TOKEN_ENDPOINT) {
        tokenCounter++;
        return jsonResponse({
          access_token: `at_${tokenCounter}`,
          refresh_token: `rt_${tokenCounter}`,
          token_type: "bearer",
          expires_in: 14400,
          scope:
            "design:meta:read design:content:read design:content:write asset:read asset:write folder:read folder:write brandtemplate:meta:read brandtemplate:content:read comment:read comment:write",
        });
      }

      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      // Trigger 401 once on expired_token test
      if (url.pathname === "/rest/v1/designs/DA_401" && authHeader === "Bearer at_1") {
        return jsonResponse({ code: "invalid_access_token", message: "Expired" }, 401);
      }
      if (url.pathname === "/rest/v1/designs/DA_401" && authHeader === "Bearer at_2") {
        return jsonResponse({
          design: { id: "DA_401", title: "Refreshed", page_count: 3, updated_at: 1700000000 },
        });
      }

      if (url.pathname === "/rest/v1/designs/DA_RATE") {
        rateLimitHits++;
        if (rateLimitHits === 1) {
          return jsonResponse({ code: "too_many_requests", message: "Slow down" }, 429, {
            "Retry-After": "0",
          });
        }
        if (rateLimitHits === 2) {
          return jsonResponse({ code: "service_unavailable", message: "Transient 503" }, 503);
        }
        return jsonResponse({
          design: { id: "DA_RATE", title: "Recovered", page_count: 2, updated_at: 1700000050 },
        });
      }

      if (url.pathname === "/rest/v1/designs/DA_QUOTA") {
        return jsonResponse(
          {
            code: "quota_exceeded",
            message: "Plan quota exhausted",
            upsell_url: "https://www.canva.com/pricing",
          },
          429
        );
      }

      if (url.pathname === "/rest/v1/designs/DA_DEDUP") {
        getDesignCalls++;
        await new Promise((r) => setTimeout(r, 15));
        return jsonResponse({
          design: {
            id: "DA_DEDUP",
            title: "Dedup Deck",
            page_count: 5,
            updated_at: 1700000100,
            urls: { edit_url: "https://www.canva.com/d/DA_DEDUP" },
          },
        });
      }

      if (url.pathname === "/rest/v1/designs" && method === "GET") {
        const cont = url.searchParams.get("continuation");
        if (!cont) {
          return jsonResponse({
            items: [{ id: "D1", title: "Page 1" }],
            continuation: "page_2_cursor",
          });
        }
        return jsonResponse({
          items: [{ id: "D2", title: "Page 2" }],
        });
      }

      if (url.pathname === "/rest/v1/imports" && method === "POST") {
        const meta = JSON.parse((init?.headers as Record<string, string>)["Import-Metadata"] ?? "{}");
        expect(meta.title_base64).toBeTruthy();
        expect((init?.headers as Record<string, string>)["Content-Type"]).toBe(
          "application/octet-stream"
        );
        return jsonResponse({ job: { id: "imp_1", status: "in_progress" } });
      }
      if (url.pathname === "/rest/v1/imports/imp_1" && method === "GET") {
        return jsonResponse({
          job: {
            id: "imp_1",
            status: "success",
            result: {
              designs: [
                {
                  id: "DA_IMPORTED",
                  title: "valid-deck",
                  urls: {
                    edit_url: "https://www.canva.com/d/DA_IMPORTED",
                    view_url: "https://www.canva.com/design/DA_IMPORTED/view",
                  },
                },
              ],
            },
          },
        });
      }
      if (url.pathname === "/rest/v1/designs/DA_IMPORTED" && method === "GET") {
        return jsonResponse({
          design: {
            id: "DA_IMPORTED",
            title: "valid-deck",
            page_count: 1,
            updated_at: 1700000200,
            urls: {
              edit_url: "https://www.canva.com/d/DA_IMPORTED",
              view_url: "https://www.canva.com/design/DA_IMPORTED/view",
            },
          },
        });
      }

      if (url.pathname === "/rest/v1/exports" && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}"));
        if (body.format?.type === "jpg") {
          expect(body.format.quality).toBe(90);
        }
        return jsonResponse({ job: { id: "exp_1", status: "in_progress" } });
      }
      if (url.pathname === "/rest/v1/exports/exp_1" && method === "GET") {
        exportPollCalls++;
        if (exportPollCalls === 1) {
          return jsonResponse({ job: { id: "exp_1", status: "in_progress" } });
        }
        return jsonResponse({
          job: {
            id: "exp_1",
            status: "success",
            urls: ["https://export-download.canva.com/exp_1.pptx"],
          },
        });
      }

      if (url.pathname === "/rest/v1/url-asset-uploads" && method === "POST") {
        return jsonResponse({
          job: {
            id: "uau_1",
            status: "success",
            asset: { id: "asset_1", name: "chart.png", tags: [] },
          },
        });
      }

      if (url.pathname === "/rest/v1/folders" && method === "POST") {
        return jsonResponse({
          folder: { id: "fld_1", name: "Q4 Reports", created_at: 1700000000, updated_at: 1700000000 },
        });
      }

      if (url.pathname === "/rest/v1/brand-templates/BT_1/dataset" && method === "GET") {
        return jsonResponse({
          dataset: {
            headline: { type: "text" },
            hero_img: { type: "image" },
          },
        });
      }

      if (url.pathname === "/rest/v1/autofills" && method === "POST") {
        return jsonResponse({
          job: {
            id: "af_1",
            status: "success",
            result: { type: "create_design", design: { id: "DA_AUTO", title: "Autofilled" } },
          },
        });
      }

      if (url.pathname === "/rest/v1/designs/DA_IMPORTED/comments/th_1" && method === "GET") {
        return jsonResponse({
          thread: {
            id: "th_1",
            design_id: "DA_IMPORTED",
            message_plaintext: "Check metric on slide 1",
          },
        });
      }

      if (url.pathname === "/rest/v1/designs/DA_IMPORTED/comments/th_1/replies" && method === "GET") {
        return jsonResponse({
          items: [{ id: "rep_1", thread_id: "th_1", message_plaintext: "Acknowledged" }],
        });
      }

      throw new Error(`Unhandled route in mock: ${method} ${url.pathname}`);
    };

    const store = new MemoryTokenStore({
      access_token: "at_1",
      refresh_token: "rt_1",
      token_type: "bearer",
      expires_at: Date.now() + 3600_000,
      scope:
        "design:meta:read design:content:read design:content:write asset:read asset:write folder:read folder:write brandtemplate:meta:read brandtemplate:content:read comment:read comment:write",
      obtained_at: Date.now(),
    });

    const oauth = new CanvaOAuthManager({
      clientId: "cid",
      clientSecret: "csec",
      tokenStore: store,
      fetchImpl: mockFetch,
    });
    const client = new LiveCanvaClient({
      oauthManager: oauth,
      fetchImpl: mockFetch,
      pollInitialMs: 10,
      pollMaxMs: 25,
    });

    // 401 refresh + retry
    const d401 = await client.getDesign("DA_401");
    expect(d401.title).toBe("Refreshed");

    // 429 Retry-After + 503 exponential backoff recovery
    const dRate = await client.getDesign("DA_RATE");
    expect(dRate.title).toBe("Recovered");
    expect(rateLimitHits).toBe(3);

    // 429 quota_exceeded stops immediately without retries
    await expect(client.getDesign("DA_QUOTA")).rejects.toMatchObject({
      code: "RATE_LIMITED",
      apiCode: "quota_exceeded",
    });

    // Request dedup for identical concurrent getDesign
    const [dd1, dd2] = await Promise.all([client.getDesign("DA_DEDUP"), client.getDesign("DA_DEDUP")]);
    expect(dd1.id).toBe("DA_DEDUP");
    expect(dd2.id).toBe("DA_DEDUP");
    expect(getDesignCalls).toBe(1);

    // Conflict detection when remote timestamp advances
    expect(client.checkOptimisticLock("DA_DEDUP", 1700000100).isConflict).toBe(false);
    expect(client.checkOptimisticLock("DA_DEDUP", 1700000999).isConflict).toBe(true);

    // Continuation pagination
    const allDesigns = await client.listAllDesigns();
    expect(allDesigns.map((d) => d.id)).toEqual(["D1", "D2"]);

    // Import binary PPTX + reject corrupt non-PK file
    await expect(client.importDesignFile(badPptxPath)).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    const imp = await client.importDesignFile(validPptxPath);
    expect(imp.status).toBe("success");
    expect(imp.result?.designs?.[0]?.id).toBe("DA_IMPORTED");

    // Async export polling + jpg default quality
    const exp = await client.exportDesign("DA_IMPORTED", "jpg");
    expect(exp.urls?.[0]).toContain("exp_1");
    expect(exportPollCalls).toBe(2);

    // Asset upload, Folder, Brand template dataset + Autofill, Comment thread + replies
    const assetJob = await client.uploadAsset("https://example.com/chart.png", "chart");
    expect(assetJob.asset?.id).toBe("asset_1");
    const folder = await client.createFolder("Q4 Reports");
    expect(folder.id).toBe("fld_1");
    const datasetRes = await client.getBrandTemplateDataset("BT_1");
    expect(Object.keys(datasetRes.dataset ?? {})).toEqual(["headline", "hero_img"]);
    const autofill = await client.autofillBrandTemplate(
      "BT_1",
      { headline: { type: "text", text: "Hello" } },
      "Auto Title"
    );
    expect(autofill.result?.design?.id).toBe("DA_AUTO");

    const thread = await client.getCommentThread("DA_IMPORTED", "th_1");
    expect(thread.id).toBe("th_1");
    const replies = await client.listCommentReplies("DA_IMPORTED", "th_1");
    expect(replies.items).toHaveLength(1);

    // Explicitly unsupported Canva v1 endpoints
    await expect(client.getBrandKits()).rejects.toBeInstanceOf(CanvaUnsupportedCapabilityError);
    await expect(client.listAllDesignCommentThreads()).rejects.toBeInstanceOf(
      CanvaUnsupportedCapabilityError
    );

    // AbortSignal cancellation
    const controller = new AbortController();
    controller.abort();
    await expect(client.getDesign("DA_CANCEL", controller.signal)).rejects.toMatchObject({
      code: "CANCELLED",
    });
  });

  it("canva_sync_to_cloud & connect tools enforce AUTH_REQUIRED, import verification, and UNSUPPORTED_CAPABILITY", async () => {
    // 1. Unauthenticated client -> tools must fail with AUTH_REQUIRED, no fake Design IDs
    const unauthServer = new McpServer({ name: "test-unauth", version: "4.0.0" });
    const unauthOAuth = new CanvaOAuthManager({
      clientId: "cid",
      clientSecret: "csec",
      tokenStore: new MemoryTokenStore(null),
      accessToken: "",
    });
    const unauthClient = new LiveCanvaClient({ oauthManager: unauthOAuth });
    registerConnectTools(unauthServer, unauthClient);

    const registeredTools = (unauthServer as any)._registeredTools;
    const syncResNoAuth = await registeredTools["canva_sync_to_cloud"].handler(
      {
        mode: "import_new",
        presentation_path: validPptxPath,
        export_format: "pptx",
      },
      {}
    );
    expect(syncResNoAuth.isError).toBe(true);
    const parsedNoAuth = JSON.parse(syncResNoAuth.content[0].text);
    expect(parsedNoAuth.errorCode).toBe("AUTH_REQUIRED");
    expect(parsedNoAuth.designId).toBeUndefined();

    // 2. Authenticated client with mock contract fetch
    const authStore = new MemoryTokenStore({
      access_token: "at_live",
      token_type: "bearer",
      expires_at: Date.now() + 3600_000,
      scope: "design:meta:read design:content:read design:content:write",
      obtained_at: Date.now(),
    });
    const mockFetch: typeof fetch = async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname === "/rest/v1/imports" && init?.method === "POST") {
        return jsonResponse({
          job: {
            id: "imp_sync",
            status: "success",
            result: {
              designs: [
                {
                  id: "DA_REAL_IMPORT",
                  title: "Synced Deck",
                  urls: {
                    edit_url: "https://www.canva.com/d/DA_REAL_IMPORT",
                    view_url: "https://www.canva.com/design/DA_REAL_IMPORT/view",
                  },
                },
              ],
            },
          },
        });
      }
      if (url.pathname === "/rest/v1/designs/DA_REAL_IMPORT") {
        return jsonResponse({
          design: {
            id: "DA_REAL_IMPORT",
            title: "Synced Deck",
            page_count: 1,
            updated_at: 1700000500,
            urls: {
              edit_url: "https://www.canva.com/d/DA_REAL_IMPORT",
              view_url: "https://www.canva.com/design/DA_REAL_IMPORT/view",
            },
          },
        });
      }
      throw new Error(`Unexpected fetch: ${url.pathname}`);
    };
    const authOAuth = new CanvaOAuthManager({
      clientId: "cid",
      clientSecret: "csec",
      tokenStore: authStore,
      fetchImpl: mockFetch,
    });
    const authClient = new LiveCanvaClient({ oauthManager: authOAuth, fetchImpl: mockFetch });
    const authServer = new McpServer({ name: "test-auth", version: "4.0.0" });
    registerConnectTools(authServer, authClient);
    const authTools = (authServer as any)._registeredTools;

    // Two-way sync & update_existing explicitly unsupported
    for (const unsupportedMode of ["two_way_sync", "update_existing"] as const) {
      const res = await authTools["canva_sync_to_cloud"].handler(
        { mode: unsupportedMode, design_id: "DA_REAL_IMPORT", export_format: "pptx" },
        {}
      );
      expect(res.isError).toBe(true);
      expect(JSON.parse(res.content[0].text).errorCode).toBe("UNSUPPORTED_CAPABILITY");
    }

    // Valid import_new succeeds and returns verified pageCount & URLs
    const okRes = await authTools["canva_sync_to_cloud"].handler(
      { mode: "import_new", presentation_path: validPptxPath, export_format: "pptx" },
      {}
    );
    expect(okRes.isError).toBeUndefined();
    const okJson = JSON.parse(okRes.content[0].text);
    expect(okJson.status).toBe("SUCCESS");
    expect(okJson.designId).toBe("DA_REAL_IMPORT");
    expect(okJson.pageCount).toBe(1);
    expect(okJson.cloudUrls.editUrl).toBe("https://www.canva.com/d/DA_REAL_IMPORT");

    // Nonexistent local file fails clearly
    const missingRes = await authTools["canva_sync_to_cloud"].handler(
      {
        mode: "import_new",
        presentation_path: path.join(tmpDir, "missing-deck.pptx"),
        export_format: "pptx",
      },
      {}
    );
    expect(missingRes.isError).toBe(true);

    // Brand kit sync explicitly unsupported
    const bkRes = await authTools["canva_sync_brand_kit"].handler({}, {});
    expect(bkRes.isError).toBe(true);
    expect(JSON.parse(bkRes.content[0].text).errorCode).toBe("UNSUPPORTED_CAPABILITY");

    // Explicit MockCanvaClient works only when explicitly instantiated for demos/tests
    const mockOnly = new MockCanvaClient();
    const mockImport = await mockOnly.importDesignFile(validPptxPath, { title: "Demo Mock" });
    expect(mockImport.result?.designs?.[0]?.id).toMatch(/^mock_design_/);
  });
});
