"use client";

/**
 * Root error boundary — used only when the root layout itself fails, so it
 * must render its own <html> and <body>. Same friendly, non-technical
 * message as the route-level boundary.
 */
import React, { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Global error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          background: "#F8F9F6",
          color: "#242824",
          fontFamily: "system-ui, -apple-system, sans-serif",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem 1rem",
        }}
      >
        <div style={{ maxWidth: 440, textAlign: "center" }}>
          <p
            style={{
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.2em",
              textTransform: "uppercase",
              color: "#B45309",
              margin: "0 0 1rem",
            }}
          >
            Something went wrong
          </p>
          <h1 style={{ fontSize: 32, fontWeight: 600, margin: "0 0 1rem" }}>
            We hit a temporary problem
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: "#6F7770", margin: "0 0 1.5rem" }}>
            Please try again — this is usually temporary. If it keeps happening, our team is
            happy to help.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              padding: "12px 24px",
              borderRadius: 999,
              background: "#104D38",
              color: "#fff",
              border: "none",
              fontSize: 14,
              fontWeight: 600,
              cursor: "pointer",
              margin: "0 8px 8px 0",
            }}
          >
            Try again
          </button>
          <a
            href="/"
            style={{
              display: "inline-block",
              padding: "12px 24px",
              borderRadius: 999,
              background: "#fff",
              border: "1px solid rgba(0,0,0,0.1)",
              color: "#242824",
              fontSize: 14,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Back to homepage
          </a>
        </div>
      </body>
    </html>
  );
}
