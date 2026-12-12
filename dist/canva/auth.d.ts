import { TokenStore } from "./token-store.js";
import { CanvaTokenRecord } from "./types.js";
export declare const CANVA_AUTHORIZE_ENDPOINT = "https://www.canva.com/api/oauth/authorize";
export declare const CANVA_TOKEN_ENDPOINT = "https://api.canva.com/rest/v1/oauth/token";
export declare const CANVA_REVOKE_ENDPOINT = "https://api.canva.com/rest/v1/oauth/revoke";
export declare const CANVA_INTROSPECT_ENDPOINT = "https://api.canva.com/rest/v1/oauth/introspect";
export declare const OFFICIAL_CANVA_USER_SCOPES: readonly ["asset:read", "asset:write", "brandtemplate:content:read", "brandtemplate:content:write", "brandtemplate:meta:read", "collaboration:event", "comment:read", "comment:write", "design:content:read", "design:content:write", "design:meta:read", "design:meta:write", "email", "folder:permission:write", "folder:read", "folder:write", "openid", "profile", "profile:read"];
export declare const DEFAULT_USER_SCOPES: string[];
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
export declare function validateCanvaScopes(scopes: string[]): {
    valid: boolean;
    invalidScopes: string[];
};
export declare function generatePkcePair(): {
    codeVerifier: string;
    codeChallenge: string;
};
export declare function generateOAuthState(): string;
/**
 * Manages OAuth 2.0 Authorization Code + PKCE (S256), CSRF state verification,
 * single-use refresh token rotation with concurrency mutex, and revocation.
 */
export declare class CanvaOAuthManager {
    private readonly clientId;
    private readonly clientSecret;
    private readonly redirectUri?;
    private readonly store;
    private readonly fetchFn;
    private readonly refreshMarginMs;
    private readonly envAccessToken?;
    private readonly pendingSessions;
    private inFlightRefresh;
    constructor(config?: CanvaOAuthConfig);
    private getBasicAuthHeader;
    /**
     * Create a PKCE authorization request with S256 challenge and CSRF state token.
     */
    beginAuthorization(options?: {
        scopes?: string[];
        redirectUri?: string;
        ttlMs?: number;
    }): PkceSession;
    /**
     * Verify callback state against pending PKCE sessions and exchange authorization code for tokens.
     */
    completeAuthorization(params: {
        code: string;
        state: string;
        expectedState?: string;
        codeVerifier?: string;
        redirectUri?: string;
    }): Promise<CanvaTokenRecord>;
    private requestTokenEndpoint;
    /**
     * Rotate single-use refresh token atomically (serialized via in-flight mutex).
     */
    refreshAccessToken(explicitRefreshToken?: string): Promise<CanvaTokenRecord>;
    /**
     * Return a valid bearer token, proactively refreshing if near expiration.
     */
    getValidAccessToken(requiredScopes?: string[]): Promise<string>;
    private assertScopes;
    hasCredentials(): Promise<boolean>;
    introspectToken(token?: string): Promise<Record<string, unknown>>;
    /**
     * Revoke refresh/access token at Canva and delete local encrypted token storage.
     */
    logout(): Promise<{
        revokedRemote: boolean;
        clearedLocal: boolean;
    }>;
    getOAuthMetadata(): Promise<{
        protocol: string;
        authorization_endpoint: string;
        token_endpoint: string;
        revocation_endpoint: string;
        introspection_endpoint: string;
        code_challenge_methods_supported: string[];
        grant_types_supported: string[];
        response_types_supported: string[];
        scopes_supported: ("asset:read" | "asset:write" | "brandtemplate:content:read" | "brandtemplate:content:write" | "brandtemplate:meta:read" | "collaboration:event" | "comment:read" | "comment:write" | "design:content:read" | "design:content:write" | "design:meta:read" | "design:meta:write" | "email" | "folder:permission:write" | "folder:read" | "folder:write" | "openid" | "profile" | "profile:read")[];
        client_auth_methods_supported: string[];
        authentication_status: string;
        token_expires_at: string | null;
        granted_scopes: string[] | null;
    }>;
}
