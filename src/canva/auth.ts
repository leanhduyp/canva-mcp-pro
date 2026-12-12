import crypto from "crypto";
import { CANVA_API_BASE_URL } from "../constants.js";
import { CanvaAuthRequiredError, CanvaError } from "./errors.js";
import { EncryptedFileTokenStore, MemoryTokenStore, TokenStore } from "./token-store.js";
import { CanvaTokenRecord } from "./types.js";

export const CANVA_AUTHORIZE_ENDPOINT = "https://www.canva.com/api/oauth/authorize";
export const CANVA_TOKEN_ENDPOINT = `${CANVA_API_BASE_URL}/oauth/token`;
export const CANVA_REVOKE_ENDPOINT = `${CANVA_API_BASE_URL}/oauth/revoke`;
export const CANVA_INTROSPECT_ENDPOINT = `${CANVA_API_BASE_URL}/oauth/introspect`;

export const OFFICIAL_CANVA_USER_SCOPES = [
  "asset:read",
  "asset:write",
  "brandtemplate:content:read",
  "brandtemplate:content:write",
  "brandtemplate:meta:read",
  "collaboration:event",
  "comment:read",
  "comment:write",
  "design:content:read",
  "design:content:write",
  "design:meta:read",
  "design:meta:write",
  "email",
  "folder:permission:write",
  "folder:read",
  "folder:write",
  "openid",
  "profile",
  "profile:read",
] as const;

export const DEFAULT_USER_SCOPES = [
  "design:meta:read",
  "design:content:read",
  "design:content:write",
  "asset:read",
  "asset:write",
  "folder:read",
  "folder:write",
  "brandtemplate:meta:read",
  "brandtemplate:content:read",
  "comment:read",
  "comment:write",
  "profile:read",
];

export interface CanvaOAuthConfig {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  accessToken?: string;
  refreshToken?: string;
  tokenStore?: TokenStore;
  fetchImpl?: typeof fetch;
  refreshMarginMs?: number;
}

export interface PkceSession {
  state: string;
  codeVerifier: string;
  codeChallenge: string;
  redirectUri?: string;
  scopes: string[];
  createdAt: number;
  expiresAt: number;
  authorizationUrl: string;
}

export function validateCanvaScopes(scopes: string[]): { valid: boolean; invalidScopes: string[] } {
  const allowed = new Set<string>(OFFICIAL_CANVA_USER_SCOPES);
  const invalid = scopes.filter((s) => !allowed.has(s) && !s.startsWith("service:"));
  return { valid: invalid.length === 0, invalidScopes: invalid };
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(64).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge };
}

export function generateOAuthState(): string {
  return crypto.randomBytes(32).toString("base64url");
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Manages OAuth 2.0 Authorization Code + PKCE (S256), CSRF state verification,
 * single-use refresh token rotation with concurrency mutex, and revocation.
 */
export class CanvaOAuthManager {
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUri?: string;
  private readonly store: TokenStore;
  private readonly fetchFn: typeof fetch;
  private readonly refreshMarginMs: number;
  private readonly envAccessToken?: string;
  private readonly pendingSessions: Map<string, PkceSession> = new Map();
  private inFlightRefresh: Promise<CanvaTokenRecord> | null = null;

  constructor(config: CanvaOAuthConfig = {}) {
    this.clientId = config.clientId ?? process.env.CANVA_CLIENT_ID ?? "";
    this.clientSecret = config.clientSecret ?? process.env.CANVA_CLIENT_SECRET ?? "";
    this.redirectUri = config.redirectUri ?? process.env.CANVA_REDIRECT_URI;
    this.envAccessToken = config.accessToken ?? process.env.CANVA_ACCESS_TOKEN;
    this.fetchFn = config.fetchImpl ?? fetch;
    this.refreshMarginMs = config.refreshMarginMs ?? 60_000;

    if (config.tokenStore) {
      this.store = config.tokenStore;
    } else if (config.accessToken || config.refreshToken) {
      this.store = new MemoryTokenStore(
        config.accessToken
          ? {
              access_token: config.accessToken,
              refresh_token: config.refreshToken,
              token_type: "bearer",
              expires_at: Date.now() + 4 * 3600 * 1000,
              obtained_at: Date.now(),
            }
          : null
      );
    } else {
      this.store = new EncryptedFileTokenStore();
    }
  }

  private getBasicAuthHeader(): string {
    if (!this.clientId || !this.clientSecret) {
      throw new CanvaError(
        "OAUTH_ERROR",
        "CANVA_CLIENT_ID and CANVA_CLIENT_SECRET are required for OAuth token exchange, refresh, or revocation."
      );
    }
    const creds = Buffer.from(`${this.clientId}:${this.clientSecret}`, "utf-8").toString("base64");
    return `Basic ${creds}`;
  }

  /**
   * Create a PKCE authorization request with S256 challenge and CSRF state token.
   */
  beginAuthorization(options: {
    scopes?: string[];
    redirectUri?: string;
    ttlMs?: number;
  } = {}): PkceSession {
    if (!this.clientId) {
      throw new CanvaError("OAUTH_ERROR", "CANVA_CLIENT_ID is required to generate an authorization URL.");
    }
    const scopes = options.scopes && options.scopes.length > 0 ? options.scopes : DEFAULT_USER_SCOPES;
    const scopeCheck = validateCanvaScopes(scopes);
    if (!scopeCheck.valid) {
      throw new CanvaError(
        "MISSING_SCOPE",
        `Unsupported Canva OAuth scope(s): ${scopeCheck.invalidScopes.join(", ")}`
      );
    }

    const { codeVerifier, codeChallenge } = generatePkcePair();
    const state = generateOAuthState();
    const redirectUri = options.redirectUri ?? this.redirectUri;
    const now = Date.now();
    const expiresAt = now + (options.ttlMs ?? 10 * 60_000);

    const url = new URL(CANVA_AUTHORIZE_ENDPOINT);
    url.searchParams.set("code_challenge", codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("scope", scopes.join(" "));
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", this.clientId);
    url.searchParams.set("state", state);
    if (redirectUri) {
      url.searchParams.set("redirect_uri", redirectUri);
    }

    const session: PkceSession = {
      state,
      codeVerifier,
      codeChallenge,
      redirectUri,
      scopes,
      createdAt: now,
      expiresAt,
      authorizationUrl: url.toString(),
    };

    // Purge expired pending PKCE sessions
    for (const [k, s] of this.pendingSessions.entries()) {
      if (s.expiresAt <= now) this.pendingSessions.delete(k);
    }
    this.pendingSessions.set(state, session);
    return session;
  }

  /**
   * Verify callback state against pending PKCE sessions and exchange authorization code for tokens.
   */
  async completeAuthorization(params: {
    code: string;
    state: string;
    expectedState?: string;
    codeVerifier?: string;
    redirectUri?: string;
  }): Promise<CanvaTokenRecord> {
    if (!params.code) {
      throw new CanvaError("OAUTH_ERROR", "Authorization code is missing.");
    }

    let verifier = params.codeVerifier;
    let redirect = params.redirectUri ?? this.redirectUri;

    if (params.expectedState !== undefined) {
      if (!timingSafeStringEqual(params.expectedState, params.state)) {
        throw new CanvaError("OAUTH_STATE_MISMATCH", "OAuth state verification failed (possible CSRF).");
      }
    } else {
      const session = this.pendingSessions.get(params.state);
      if (!session) {
        throw new CanvaError("OAUTH_STATE_MISMATCH", "Unknown or expired OAuth state parameter.");
      }
      this.pendingSessions.delete(params.state);
      if (Date.now() > session.expiresAt) {
        throw new CanvaError("OAUTH_ERROR", "PKCE authorization session expired.");
      }
      verifier = verifier ?? session.codeVerifier;
      redirect = redirect ?? session.redirectUri;
    }

    if (!verifier) {
      throw new CanvaError("OAUTH_ERROR", "PKCE code_verifier is required.");
    }

    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code_verifier: verifier,
      code: params.code,
    });
    if (redirect) {
      body.set("redirect_uri", redirect);
    }

    const record = await this.requestTokenEndpoint(body);
    await this.store.save(record);
    return record;
  }

  private async requestTokenEndpoint(body: URLSearchParams): Promise<CanvaTokenRecord> {
    const res = await this.fetchFn(CANVA_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: this.getBasicAuthHeader(),
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: body.toString(),
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errCode = data.error || data.code || "oauth_error";
      const errDesc = data.error_description || data.message || `HTTP ${res.status}`;
      throw new CanvaError("OAUTH_ERROR", `Canva OAuth token request failed (${errCode}): ${errDesc}`, {
        httpStatus: res.status,
        apiCode: String(errCode),
      });
    }

    const expiresInSec = typeof data.expires_in === "number" ? data.expires_in : 14400;
    const now = Date.now();
    return {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      token_type: data.token_type || "bearer",
      expires_at: now + expiresInSec * 1000,
      scope: data.scope,
      obtained_at: now,
    };
  }

  /**
   * Rotate single-use refresh token atomically (serialized via in-flight mutex).
   */
  async refreshAccessToken(explicitRefreshToken?: string): Promise<CanvaTokenRecord> {
    if (this.inFlightRefresh) {
      return this.inFlightRefresh;
    }

    this.inFlightRefresh = (async () => {
      try {
        const stored = await this.store.load();
        const refreshToken = explicitRefreshToken || stored?.refresh_token;
        if (!refreshToken) {
          throw new CanvaAuthRequiredError(
            "No refresh token available. Re-authenticate via Canva OAuth PKCE flow."
          );
        }

        const body = new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: refreshToken,
        });
        const nextRecord = await this.requestTokenEndpoint(body);
        await this.store.save(nextRecord);
        return nextRecord;
      } finally {
        this.inFlightRefresh = null;
      }
    })();

    return this.inFlightRefresh;
  }

  /**
   * Return a valid bearer token, proactively refreshing if near expiration.
   */
  async getValidAccessToken(requiredScopes: string[] = []): Promise<string> {
    const stored = await this.store.load();
    if (stored?.access_token) {
      const expiredOrExpiring = Date.now() >= stored.expires_at - this.refreshMarginMs;
      if (expiredOrExpiring) {
        if (stored.refresh_token && this.clientId && this.clientSecret) {
          const rotated = await this.refreshAccessToken(stored.refresh_token);
          this.assertScopes(rotated.scope, requiredScopes);
          return rotated.access_token;
        }
        throw new CanvaError("TOKEN_EXPIRED", "Canva access token expired and cannot be refreshed.", {
          httpStatus: 401,
        });
      }
      this.assertScopes(stored.scope, requiredScopes);
      return stored.access_token;
    }

    if (this.envAccessToken && this.envAccessToken.trim() !== "") {
      return this.envAccessToken.trim();
    }

    throw new CanvaAuthRequiredError();
  }

  private assertScopes(grantedScopeStr: string | undefined, requiredScopes: string[]): void {
    if (!grantedScopeStr || requiredScopes.length === 0) return;
    const granted = new Set(grantedScopeStr.split(/\s+/).filter(Boolean));
    const missing = requiredScopes.filter((s) => !granted.has(s));
    if (missing.length > 0) {
      throw new CanvaError(
        "MISSING_SCOPE",
        `Access token lacks required Canva OAuth scope(s): ${missing.join(", ")}`,
        { httpStatus: 403, details: { missingScopes: missing } }
      );
    }
  }

  async hasCredentials(): Promise<boolean> {
    if (this.envAccessToken && this.envAccessToken.trim() !== "") return true;
    const stored = await this.store.load();
    return Boolean(stored?.access_token);
  }

  async introspectToken(token?: string): Promise<Record<string, unknown>> {
    const targetToken = token || (await this.getValidAccessToken());
    const body = new URLSearchParams({ token: targetToken });
    const res = await this.fetchFn(CANVA_INTROSPECT_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: this.getBasicAuthHeader(),
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: body.toString(),
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new CanvaError("OAUTH_ERROR", `Token introspection failed (${res.status})`, {
        httpStatus: res.status,
      });
    }
    return data;
  }

  /**
   * Revoke refresh/access token at Canva and delete local encrypted token storage.
   */
  async logout(): Promise<{ revokedRemote: boolean; clearedLocal: boolean }> {
    const stored = await this.store.load();
    const tokenToRevoke = stored?.refresh_token || stored?.access_token || this.envAccessToken;
    let revokedRemote = false;

    if (tokenToRevoke && this.clientId && this.clientSecret) {
      const body = new URLSearchParams({ token: tokenToRevoke });
      const res = await this.fetchFn(CANVA_REVOKE_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: this.getBasicAuthHeader(),
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: body.toString(),
      });
      if (!res.ok) {
        const errData: any = await res.json().catch(() => ({}));
        throw new CanvaError(
          "OAUTH_ERROR",
          `Canva token revocation failed (${errData.code || res.status}): ${errData.message || res.statusText}`,
          { httpStatus: res.status }
        );
      }
      revokedRemote = true;
    }

    await this.store.clear();
    return { revokedRemote, clearedLocal: true };
  }

  async getOAuthMetadata() {
    const hasToken = await this.hasCredentials();
    const stored = await this.store.load();
    return {
      protocol: "OAuth 2.0 with PKCE (S256)",
      authorization_endpoint: CANVA_AUTHORIZE_ENDPOINT,
      token_endpoint: CANVA_TOKEN_ENDPOINT,
      revocation_endpoint: CANVA_REVOKE_ENDPOINT,
      introspection_endpoint: CANVA_INTROSPECT_ENDPOINT,
      code_challenge_methods_supported: ["S256"],
      grant_types_supported: ["authorization_code", "refresh_token", "client_credentials"],
      response_types_supported: ["code"],
      scopes_supported: [...OFFICIAL_CANVA_USER_SCOPES],
      client_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
      authentication_status: hasToken ? "AUTHENTICATED" : "AUTH_REQUIRED",
      token_expires_at: stored?.expires_at ? new Date(stored.expires_at).toISOString() : null,
      granted_scopes: stored?.scope ? stored.scope.split(/\s+/).filter(Boolean) : null,
    };
  }
}
