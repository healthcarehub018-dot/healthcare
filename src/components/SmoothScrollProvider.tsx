"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { MotionConfig } from "framer-motion";

/**
 * Root-layout motion provider.
 *
 * `lenis` (smooth scroll) is loaded as an async chunk AFTER hydration and
 * only on routes that benefit from it. It used to be imported statically
 * here, which put it in every page's critical path — Lighthouse measured
 * ~3.4s of main-thread bootup for this chunk alone on a throttled mobile
 * device, and admin/doctor staff paid it on every internal page.
 *
 * Excluded routes get native scrolling (they are app-like screens where
 * smooth-scroll hijacking is unwanted anyway):
 *   admin, doctor, account, cart, checkout, login flows.
 *
 * `MotionConfig` stays static: it is small (tree-shaken) and must wrap the
 * tree so framer-motion components honour `prefers-reduced-motion`.
 */

const NO_SMOOTH_SCROLL = [
  "/admin",
  "/doctor",
  "/account",
  "/cart",
  "/checkout",
];

function shouldSmoothScroll(pathname: string | null): boolean {
  if (!pathname) return false;
  if (NO_SMOOTH_SCROLL.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return false;
  }
  return true;
}

export function SmoothScrollProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [enabled, setEnabled] = useState(false);

  // Decide after mount: SSR HTML must stay identical for every route.
  useEffect(() => {
    setEnabled(shouldSmoothScroll(window.location.pathname));
  }, [pathname]);

  useEffect(() => {
    if (!enabled) return;
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    // Touch devices keep native momentum scrolling — lenis only adds a
    // continuous rAF loop there (measured as pure main-thread waste on
    // throttled mobile). Wheel smoothing only matters for fine pointers.
    if (!window.matchMedia("(pointer: fine)").matches) {
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let lenisInstance: { raf: (t: number) => void; destroy: () => void } | null =
      null;

    const start = async () => {
      if (cancelled) return;
      try {
        const { default: Lenis } = await import("lenis");
        if (cancelled) return;
        const lenis = new Lenis({
          lerp: 0.085,
          smoothWheel: true,
          wheelMultiplier: 0.95,
          touchMultiplier: 1.5,
        });
        lenisInstance = lenis;
        const raf = (time: number) => {
          if (cancelled) return;
          lenis.raf(time);
          rafId = requestAnimationFrame(raf);
        };
        rafId = requestAnimationFrame(raf);
      } catch (error) {
        console.error("Smooth scroll failed to load:", error);
      }
    };

    // Defer past hydration so it never competes with first paint.
    const hasIdleCallback = typeof window.requestIdleCallback === "function";
    const idle: number = hasIdleCallback
      ? window.requestIdleCallback(start, { timeout: 2500 })
      : window.setTimeout(start, 200);

    return () => {
      cancelled = true;
      if (hasIdleCallback) {
        window.cancelIdleCallback(idle);
      } else {
        window.clearTimeout(idle);
      }
      cancelAnimationFrame(rafId);
      lenisInstance?.destroy();
      lenisInstance = null;
    };
  }, [enabled]);

  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
