/**
 * Request-scoped memoization for server code.
 *
 * Next.js vendors a React canary for App Router bundles, which exports
 * `cache()` — deduplicates a data fetch across every caller within a single
 * server render / server action (cleared between requests, never reused
 * across them). Plain `react` (what `tsx --test` resolves, and what runs
 * outside a React render) has no `cache`, so we fall back to the identity
 * function: no dedupe, but identical behaviour and no stale reuse.
 */
import * as React from "react";

type AnyFn = (...args: never[]) => unknown;

const reactCache = (React as unknown as {
  cache?: <T extends AnyFn>(fn: T) => T;
}).cache;

/** Memoize `fn` for the lifetime of the current request when possible. */
export function requestCache<T extends AnyFn>(fn: T): T {
  return reactCache ? reactCache(fn) : fn;
}
