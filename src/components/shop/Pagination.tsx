import React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** Server-rendered pagination — links only, no client state. */
export function Pagination({
  page,
  totalPages,
  hrefFor,
}: {
  page: number;
  totalPages: number;
  hrefFor: (page: number) => string;
}) {
  if (totalPages <= 1) return null;

  const window: number[] = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, page + 2);
  for (let index = start; index <= end; index++) window.push(index);

  return (
    <nav
      aria-label="Pagination"
      className="mt-10 flex items-center justify-center gap-2"
    >
      {page > 1 ? (
        <Link
          href={hrefFor(page - 1)}
          className="inline-flex items-center gap-1 px-4 py-2.5 rounded-full bg-white border border-black/5 text-sm font-semibold hover:border-[#104D38] hover:text-[#104D38] transition-colors"
        >
          <ChevronLeft className="w-4 h-4" /> Prev
        </Link>
      ) : (
        <span className="inline-flex items-center gap-1 px-4 py-2.5 rounded-full bg-white border border-black/5 text-sm font-semibold text-gray-500 cursor-not-allowed">
          <ChevronLeft className="w-4 h-4" /> Prev
        </span>
      )}

      {start > 1 && (
        <>
          <Link
            href={hrefFor(1)}
            className="w-10 h-10 rounded-full bg-white border border-black/5 text-sm font-bold flex items-center justify-center hover:border-[#104D38] hover:text-[#104D38] transition-colors"
          >
            1
          </Link>
          {start > 2 && <span className="px-1 text-[#6A716B]">…</span>}
        </>
      )}

      {window.map((target) =>
        target === page ? (
          <span
            key={target}
            aria-current="page"
            className="w-10 h-10 rounded-full bg-[#104D38] text-white text-sm font-bold flex items-center justify-center"
          >
            {target}
          </span>
        ) : (
          <Link
            key={target}
            href={hrefFor(target)}
            className="w-10 h-10 rounded-full bg-white border border-black/5 text-sm font-bold flex items-center justify-center hover:border-[#104D38] hover:text-[#104D38] transition-colors"
          >
            {target}
          </Link>
        )
      )}

      {end < totalPages && (
        <>
          {end < totalPages - 1 && <span className="px-1 text-[#6A716B]">…</span>}
          <Link
            href={hrefFor(totalPages)}
            className="w-10 h-10 rounded-full bg-white border border-black/5 text-sm font-bold flex items-center justify-center hover:border-[#104D38] hover:text-[#104D38] transition-colors"
          >
            {totalPages}
          </Link>
        </>
      )}

      {page < totalPages ? (
        <Link
          href={hrefFor(page + 1)}
          className="inline-flex items-center gap-1 px-4 py-2.5 rounded-full bg-white border border-black/5 text-sm font-semibold hover:border-[#104D38] hover:text-[#104D38] transition-colors"
        >
          Next <ChevronRight className="w-4 h-4" />
        </Link>
      ) : (
        <span className="inline-flex items-center gap-1 px-4 py-2.5 rounded-full bg-white border border-black/5 text-sm font-semibold text-gray-500 cursor-not-allowed">
          Next <ChevronRight className="w-4 h-4" />
        </span>
      )}
    </nav>
  );
}
