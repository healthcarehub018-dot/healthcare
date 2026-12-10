/**
 * Consistent error logging for server code (audit P3-6).
 *
 * Use it where a catch block swallows an error the user only sees as a generic
 * failure message — so the server log still records the cause. Intentional
 * fallbacks (rate-limiter unavailable, missing request scope, invalid token)
 * stay silent and keep their explanatory comment instead.
 */
export function logError(context: string, error: unknown): void {
  console.error(`[${context}]`, error instanceof Error ? error.message : error);
}
