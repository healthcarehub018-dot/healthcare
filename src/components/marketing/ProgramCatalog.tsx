"use client";

/**
 * Category filter + program grid for /programs.
 *
 * The page itself must stay a Server Component (it is ISR-cached), so the
 * `?category=` reading happens here via `useSearchParams()` inside a tight
 * Suspense boundary — only this subtree client-renders. The Suspense
 * fallback renders the pills ("All" active) plus the unfiltered grid,
 * which is byte-identical to the common no-`?category` case, so there is
 * no layout shift on load.
 */
import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ProgramCard, type ProgramItem } from "./ProgramCard";

export interface ProgramCatalogItem {
  program: ProgramItem;
  serviceSlug: string | null;
}

interface ServiceOption {
  slug: string;
  title: string;
}

function Pills({
  services,
  activeCategory,
}: {
  services: ServiceOption[];
  activeCategory: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 mb-12">
      <a
        href="/programs"
        aria-current={activeCategory === "all" ? "true" : undefined}
        className={`px-5 py-2.5 rounded-full text-sm font-semibold transition-all ${
          activeCategory === "all"
            ? "bg-[#104D38] text-white shadow-sm"
            : "bg-white text-[#242824] hover:bg-gray-100 border border-black/5"
        }`}
      >
        All Programs
      </a>
      {services.map((s) => (
        <a
          key={s.slug}
          href={`/programs?category=${s.slug}`}
          aria-current={activeCategory === s.slug ? "true" : undefined}
          className={`px-5 py-2.5 rounded-full text-sm font-semibold transition-all ${
            activeCategory === s.slug
              ? "bg-[#104D38] text-white shadow-sm"
              : "bg-white text-[#242824] hover:bg-gray-100 border border-black/5"
          }`}
        >
          {s.title}
        </a>
      ))}
    </div>
  );
}

function Grid({ items }: { items: ProgramCatalogItem[] }) {
  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
        {items.map(({ program }) => (
          <ProgramCard
            key={program.id ?? program.slug ?? program.title}
            program={program}
          />
        ))}
      </div>

      {items.length === 0 && (
        <div className="text-center py-20 bg-white rounded-3xl border border-black/5 p-8 max-w-md mx-auto">
          <h3 className="text-xl font-bold text-[#242824] mb-2">
            No programs currently found
          </h3>
          <p className="text-sm text-[#6F7770] mb-6">
            We are continually expanding our clinical portfolio.
          </p>
          <a
            href="/assessment"
            className="inline-block px-6 py-3 rounded-full bg-[#104D38] text-white font-semibold text-sm"
          >
            Inquire With Care Team
          </a>
        </div>
      )}
    </>
  );
}

function Catalog({
  items,
  services,
}: {
  items: ProgramCatalogItem[];
  services: ServiceOption[];
}) {
  const searchParams = useSearchParams();
  const activeCategory = searchParams.get("category") || "all";

  const filtered =
    activeCategory === "all"
      ? items
      : items.filter((i) => i.serviceSlug === activeCategory);

  return (
    <>
      <Pills services={services} activeCategory={activeCategory} />
      <Grid items={filtered} />
    </>
  );
}

export function ProgramCatalog({
  items,
  services,
}: {
  items: ProgramCatalogItem[];
  services: ServiceOption[];
}) {
  return (
    <Suspense
      fallback={
        <>
          <Pills services={services} activeCategory="all" />
          <Grid items={items} />
        </>
      }
    >
      <Catalog items={items} services={services} />
    </Suspense>
  );
}
