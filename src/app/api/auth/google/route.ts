/**
 * GET /api/auth/google — starts the Google OAuth flow.
 *
 * Sets a short-lived httpOnly cookie holding { state, nonce, next, mode } and
 * redirects to Google's consent screen. `mode` is decided from the CURRENT
 * session: "link" when a customer is already signed in (Settings → link
 * Google), "signin" otherwise.
 */
import { NextRequest, NextResponse } from "next/server";
import {
  buildGoogleAuthUrl,
  generateRandomState,
  isValidRedirectTarget,
} from "@/lib/shop/google-auth";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { enforceRateLimit, getClientIdentifier } from "@/lib/chatbot/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OAUTH_STATE_COOKIE = "suzzmed_oauth_state";
const STATE_MAX_AGE_SEC = 600; // 10 minutes

interface OAuthState {
  state: string;
  nonce: string;
  next: string;
  mode: "signin" | "link";
}

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      new URL("/account?error=google_not_configured", origin),
      303
    );
  }

  try {
    const limit = await enforceRateLimit({
      identifier: getClientIdentifier(request.headers),
      prefix: "rl_google_oauth",
      limit: 15,
      windowSec: 300,
    });
    if (!limit.allowed) {
      return NextResponse.redirect(
        new URL("/account?error=too_many_attempts", origin),
        303
      );
    }
  } catch {
    // Limiter unavailable — availability first.
  }

  const customer = await getCurrentCustomer();
  const requestedNext = request.nextUrl.searchParams.get("next");
  const state: OAuthState = {
    state: generateRandomState(),
    nonce: generateRandomState(),
    next: isValidRedirectTarget(requestedNext)
      ? requestedNext
      : customer
        ? "/my-account"
        : "/account",
    mode: customer ? "link" : "signin",
  };

  const authorizeUrl = buildGoogleAuthUrl({
    clientId,
    redirectUri: `${origin}/api/auth/google/callback`,
    state: state.state,
    nonce: state.nonce,
  });

  const response = NextResponse.redirect(new URL(authorizeUrl), 303);
  response.cookies.set(OAUTH_STATE_COOKIE, JSON.stringify(state), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: STATE_MAX_AGE_SEC,
  });
  return response;
}
