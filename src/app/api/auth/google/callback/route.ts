/**
 * GET /api/auth/google/callback — completes the Google OAuth flow.
 *
 * Order of checks (all must pass before anything is written):
 *   1. state cookie present and `state` param matches (timing-safe) — CSRF.
 *   2. code exchanged server-side for an ID token (client secret never
 *      leaves the server).
 *   3. ID token verified: RS256 against Google's JWKS, exact issuer,
 *      our audience, expiry, nonce, email_verified (see google-auth.ts).
 *   4. Then, depending on the mode stored at flow start:
 *        link   — the signed-in customer's email must EQUAL the Google email;
 *                 only then is providerAccountId linked (never a merge of two
 *                 different accounts, never an unverified-email auto-link).
 *        signin — sign in when the Google account is already linked, or when
 *                 an existing account with the same email is VERIFIED; create
 *                 a new customer otherwise. An existing LOCAL account whose
 *                 email is NOT verified is rejected with guidance (no
 *                 auto-merge on an unverified email).
 *
 * Every failure redirects to a safe page with a stable error code — raw
 * tokens, codes and secrets are never echoed to the browser or logged.
 */
import { NextRequest, NextResponse } from "next/server";
import {
  exchangeCodeForIdToken,
  verifyGoogleIdToken,
  safeEqual,
  GoogleAuthError,
  type GoogleProfile,
} from "@/lib/shop/google-auth";
import {
  getCurrentCustomer,
  signInGoogleCustomer,
} from "@/lib/shop/customers";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OAUTH_STATE_COOKIE = "suzzmed_oauth_state";

interface OAuthState {
  state: string;
  nonce: string;
  next: string;
  mode: "signin" | "link";
}

function clearStateCookie(response: NextResponse): void {
  response.cookies.set(OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

function redirectWith(
  origin: string,
  path: string,
  init?: (response: NextResponse) => void
): NextResponse {
  const response = NextResponse.redirect(new URL(path, origin), 303);
  clearStateCookie(response);
  init?.(response);
  return response;
}

function errorPath(mode: OAuthState["mode"] | null, code: string): string {
  if (mode === "link") return `/my-account/settings?error=${code}`;
  return `/account?error=${code}`;
}

function appendParam(path: string, key: string, value: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;
}

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const params = request.nextUrl.searchParams;

  // --- 1. state cookie + timing-safe comparison ---------------------------
  let stateData: OAuthState | null = null;
  const rawCookie = request.cookies.get(OAUTH_STATE_COOKIE)?.value;
  if (rawCookie) {
    try {
      const parsed = JSON.parse(rawCookie) as OAuthState;
      if (
        typeof parsed.state === "string" &&
        typeof parsed.nonce === "string" &&
        (parsed.mode === "signin" || parsed.mode === "link")
      ) {
        stateData = parsed;
      }
    } catch {
      stateData = null;
    }
  }
  const queryState = params.get("state");
  if (
    !stateData ||
    !queryState ||
    !safeEqual(stateData.state, queryState)
  ) {
    return redirectWith(origin, errorPath(stateData?.mode ?? null, "oauth_state"));
  }

  // --- 2. provider denial / missing code ----------------------------------
  const providerError = params.get("error");
  if (providerError) {
    // The user cancelled or Google denied — not a system failure.
    return redirectWith(
      origin,
      errorPath(stateData.mode, providerError === "access_denied" ? "oauth_cancelled" : "oauth_failed")
    );
  }
  const code = params.get("code");
  if (!code) {
    return redirectWith(origin, errorPath(stateData.mode, "oauth_failed"));
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return redirectWith(origin, errorPath(stateData.mode, "google_not_configured"));
  }

  // --- 3. exchange + verify ------------------------------------------------
  let profile: GoogleProfile;
  try {
    const idToken = await exchangeCodeForIdToken({
      code,
      clientId,
      clientSecret,
      redirectUri: `${origin}/api/auth/google/callback`,
    });
    profile = await verifyGoogleIdToken(idToken, {
      clientId,
      nonce: stateData.nonce,
    });
  } catch (error) {
    // Log only the stable code — never the token, code or secret.
    console.error(
      "google oauth failed:",
      error instanceof GoogleAuthError ? error.code : "unexpected_error"
    );
    return redirectWith(origin, errorPath(stateData.mode, "oauth_failed"));
  }

  const next = stateData.next;

  // --- 4a. LINK mode: signed-in customer links their Google account --------
  if (stateData.mode === "link") {
    const session = await getCurrentCustomer();
    if (!session) {
      // Session expired mid-flow — fall through to sign-in semantics.
      return signInFlow(origin, profile, next);
    }
    if (session.email.trim().toLowerCase() !== profile.email) {
      return redirectWith(origin, "/my-account/settings?error=google_email_mismatch");
    }
    try {
      const clash = await prisma.customer.findFirst({
        where: {
          providerAccountId: profile.sub,
          id: { not: session.id },
        },
        select: { id: true },
      });
      if (clash) {
        return redirectWith(origin, "/my-account/settings?error=google_already_linked");
      }
      await prisma.customer.update({
        where: { id: session.id },
        data: {
          providerAccountId: profile.sub,
          // Google proved ownership of this exact address.
          emailVerified: session.emailVerified ? undefined : new Date(),
        },
      });
      await prisma.auditLog.create({
        data: {
          adminUserId: null,
          adminName: session.name,
          entityType: "Customer",
          entityId: session.id,
          action: "LINK_GOOGLE",
          summary: `Google account linked (sub ending …${profile.sub.slice(-6)}).`,
        },
      });
    } catch (error) {
      console.error("google link error:", error);
      return redirectWith(origin, "/my-account/settings?error=link_failed");
    }
    return redirectWith(origin, appendParam(next, "linked", "1"));
  }

  // --- 4b. SIGNIN mode -----------------------------------------------------
  return signInFlow(origin, profile, next);
}

async function signInFlow(
  origin: string,
  profile: { sub: string; email: string; name: string | null },
  next: string
): Promise<NextResponse> {
  try {
    // Already linked to a Google identity?
    let customer = await prisma.customer.findFirst({
      where: { providerAccountId: profile.sub },
    });

    if (!customer) {
      const existing = await prisma.customer.findUnique({
        where: { email: profile.email },
      });
      if (existing) {
        if (!existing.active) {
          return redirectWith(origin, "/account?error=account_inactive");
        }
        if (existing.emailVerified) {
          // Both sides verified — secure linking, then sign in.
          customer = await prisma.customer.update({
            where: { id: existing.id },
            data: { providerAccountId: profile.sub },
          });
          await prisma.auditLog.create({
            data: {
              adminUserId: null,
              adminName: customer.name,
              entityType: "Customer",
              entityId: customer.id,
              action: "LINK_GOOGLE",
              summary: `Google account linked at sign-in (sub ending …${profile.sub.slice(-6)}).`,
            },
          });
        } else {
          // Local account, email never verified: no auto-merge.
          return redirectWith(origin, "/account?error=verify_first");
        }
      } else {
        // Brand-new customer, email already verified by Google.
        customer = await prisma.customer.create({
          data: {
            name: profile.name ?? "Suzzmed customer",
            email: profile.email,
            passwordHash: null,
            provider: "google",
            providerAccountId: profile.sub,
            emailVerified: new Date(),
            active: true,
          },
        });
      }
    }

    if (!customer.active) {
      return redirectWith(origin, "/account?error=account_inactive");
    }

    await signInGoogleCustomer(customer);
    return redirectWith(origin, next);
  } catch (error) {
    console.error("google sign-in error:", error);
    return redirectWith(origin, "/account?error=oauth_failed");
  }
}
