/**
 * Google OAuth 2.0 (authorization-code flow with OpenID Connect ID token).
 *
 * Security properties implemented here:
 *   * `state` — CSRF protection, compared timing-safe, stored in a short-lived
 *     httpOnly cookie set at /api/auth/google and checked at the callback.
 *   * `nonce` — replay protection, bound into the state cookie and required to
 *     match the nonce claim inside the ID token.
 *   * ID token verification WITHOUT third-party libraries: RS256 signature is
 *     verified against Google's published JWKS using node:crypto, then `iss`
 *     (exact "https://accounts.google.com"), `aud` (our client id), `exp`
 *     (60s clock skew) and `email_verified` are validated. An unverified email
 *     is rejected outright.
 *   * Only `sub`, `email`, `name`, `picture` are read from the token.
 *
 * The JWKS fetcher is injectable so tests can supply a local key set.
 */
import {
  createPublicKey,
  createVerify,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

export class GoogleAuthError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string | null;
  picture: string | null;
}

interface JwkKey {
  kty?: string;
  kid?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
}

interface Jwks {
  keys: JwkKey[];
}

export const GOOGLE_ISSUER = "https://accounts.google.com";
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const CLOCK_SKEW_SEC = 60;

// --- state / nonce ---------------------------------------------------------

export function generateRandomState(): string {
  return randomBytes(32).toString("base64url");
}

/** Timing-safe string compare for secrets (state, nonce). */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/** Only same-site absolute-path redirects are allowed as `next` targets. */
export function isValidRedirectTarget(
  path: string | null | undefined
): path is string {
  if (!path) return false;
  return path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/\\");
}

// --- authorization URL ------------------------------------------------------

export function buildGoogleAuthUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  scope?: string;
}): string {
  const params = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: input.scope ?? "openid email profile",
    state: input.state,
    nonce: input.nonce,
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

// --- code exchange ----------------------------------------------------------

export async function exchangeCodeForIdToken(input: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<string> {
  let response: Response;
  try {
    response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: input.code,
        client_id: input.clientId,
        client_secret: input.clientSecret,
        redirect_uri: input.redirectUri,
        grant_type: "authorization_code",
      }),
    });
  } catch {
    throw new GoogleAuthError("token_exchange_failed");
  }
  if (!response.ok) {
    throw new GoogleAuthError("token_exchange_failed");
  }
  const data = (await response.json()) as { id_token?: string };
  if (!data.id_token) {
    throw new GoogleAuthError("token_exchange_failed");
  }
  return data.id_token;
}

// --- JWKS (with a small cache) ---------------------------------------------

let jwksCache: { jwks: Jwks; fetchedAt: number } | null = null;
const JWKS_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

async function defaultJwksFetcher(): Promise<Jwks> {
  if (jwksCache && Date.now() - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache.jwks;
  }
  const response = await fetch(GOOGLE_JWKS_URL, {
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new GoogleAuthError("jwks_unavailable");
  }
  const jwks = (await response.json()) as Jwks;
  jwksCache = { jwks, fetchedAt: Date.now() };
  return jwks;
}

/** Test hook — drop the cached JWKS. */
export function clearJwksCache(): void {
  jwksCache = null;
}

// --- ID token verification --------------------------------------------------

function base64UrlToString(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

function findKey(jwks: Jwks, kid: string | undefined): JwkKey | undefined {
  return jwks.keys.find(
    (key) =>
      key.kty === "RSA" &&
      (key.use === undefined || key.use === "sig") &&
      (key.alg === undefined || key.alg === "RS256") &&
      (kid === undefined || key.kid === kid)
  );
}

function verifyRs256(
  signingInput: string,
  signature: string,
  key: JwkKey
): boolean {
  if (!key.n || !key.e) return false;
  let publicKey: ReturnType<typeof createPublicKey>;
  try {
    publicKey = createPublicKey({
      key: { kty: key.kty as "RSA", n: key.n, e: key.e },
      format: "jwk",
    });
  } catch {
    return false;
  }
  const verifier = createVerify("RSA-SHA256");
  verifier.update(signingInput);
  verifier.end();
  try {
    return verifier.verify(
      publicKey,
      Buffer.from(signature, "base64url")
    );
  } catch {
    return false;
  }
}

export interface VerifyGoogleIdTokenOptions {
  clientId: string;
  nonce: string;
  /** Injected JWKS (tests) — otherwise Google's endpoint is fetched. */
  jwks?: Jwks;
  /** Injected clock (tests). */
  now?: Date;
}

/**
 * Verify a Google ID token and return the profile.
 * Throws GoogleAuthError with a stable code on any failure.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  options: VerifyGoogleIdTokenOptions
): Promise<GoogleProfile> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new GoogleAuthError("malformed_token");
  const [headerB64, payloadB64, signatureB64] = parts;

  let header: { alg?: string; kid?: string };
  let payload: {
    iss?: string;
    aud?: string | string[];
    exp?: number;
    iat?: number;
    nonce?: string;
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };
  try {
    header = JSON.parse(base64UrlToString(headerB64));
    payload = JSON.parse(base64UrlToString(payloadB64));
  } catch {
    throw new GoogleAuthError("malformed_token");
  }

  if (header.alg !== "RS256") throw new GoogleAuthError("bad_algorithm");

  const jwks = options.jwks ?? (await defaultJwksFetcher());
  let key = findKey(jwks, header.kid);
  if (!key && !options.jwks) {
    // Key rotation: force one refetch when the kid is unknown.
    clearJwksCache();
    key = findKey(await defaultJwksFetcher(), header.kid);
  }
  if (!key) throw new GoogleAuthError("unknown_key");

  const signingInput = `${headerB64}.${payloadB64}`;
  if (!verifyRs256(signingInput, signatureB64, key)) {
    throw new GoogleAuthError("bad_signature");
  }

  const now = options.now ?? new Date();
  const nowSec = Math.floor(now.getTime() / 1000);

  if (payload.iss !== GOOGLE_ISSUER) throw new GoogleAuthError("bad_issuer");
  const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audience.includes(options.clientId)) {
    throw new GoogleAuthError("bad_audience");
  }
  if (typeof payload.exp !== "number" || payload.exp < nowSec - CLOCK_SKEW_SEC) {
    throw new GoogleAuthError("expired_token");
  }
  if (typeof payload.nonce !== "string" || !safeEqual(payload.nonce, options.nonce)) {
    throw new GoogleAuthError("bad_nonce");
  }
  if (!payload.sub) throw new GoogleAuthError("missing_sub");
  if (!payload.email) throw new GoogleAuthError("missing_email");
  // Never trust an unverified email address for sign-in or account linking.
  if (payload.email_verified !== true) throw new GoogleAuthError("unverified_email");

  return {
    sub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    name: typeof payload.name === "string" && payload.name.trim()
      ? payload.name.trim().slice(0, 80)
      : null,
    picture:
      typeof payload.picture === "string" && payload.picture.startsWith("https://")
        ? payload.picture.slice(0, 500)
        : null,
  };
}
