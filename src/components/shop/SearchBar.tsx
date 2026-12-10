"use client";

/**
 * Search bar with type-ahead suggestions (DB-backed /api/shop/search).
 * Keyboard accessible: arrow keys move through suggestions, Enter opens,
 * Escape closes. No catalogue is fetched client-side — only the limited
 * suggestion list.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X, ArrowRight, UtensilsCrossed, Pill } from "lucide-react";
import { formatINR } from "@/lib/shop/money";
import { Spinner } from "./ui";

interface Suggestion {
  id: string;
  type: "MEAL" | "PRODUCT";
  name: string;
  slug: string;
  image: string | null;
  pricePaise: number;
}

function hrefFor(s: Suggestion): string {
  return s.type === "MEAL" ? `/shop/meals/${s.slug}` : `/shop/products/${s.slug}`;
}

export function SearchBar({
  autoFocus = false,
  onNavigate,
  className,
}: {
  autoFocus?: boolean;
  onNavigate?: () => void;
  className?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchSuggestions = useCallback((term: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (term.trim().length < 2) {
      setSuggestions([]);
      setOpen(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const response = await fetch(`/api/shop/search?q=${encodeURIComponent(term)}&limit=8`);
        const data = await response.json();
        setSuggestions(data.suggestions ?? []);
        setOpen(true);
        setActiveIndex(-1);
      } catch {
        setSuggestions([]);
      } finally {
        setLoading(false);
      }
    }, 220);
  }, []);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function submitSearch(term: string) {
    const trimmed = term.trim();
    if (!trimmed) return;
    setOpen(false);
    onNavigate?.();
    router.push(`/shop/meals?q=${encodeURIComponent(trimmed)}`);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, suggestions.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, -1));
    } else if (event.key === "Enter") {
      if (activeIndex >= 0 && suggestions[activeIndex]) {
        event.preventDefault();
        const suggestion = suggestions[activeIndex];
        setOpen(false);
        onNavigate?.();
        router.push(hrefFor(suggestion));
      } else {
        event.preventDefault();
        submitSearch(query);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className={`relative ${className ?? ""}`}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submitSearch(query);
        }}
        role="search"
      >
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6A716B] pointer-events-none" />
          <input
            type="search"
            value={query}
            autoFocus={autoFocus}
            onChange={(event) => {
              setQuery(event.target.value);
              fetchSuggestions(event.target.value);
            }}
            onFocus={() => suggestions.length > 0 && setOpen(true)}
            onKeyDown={handleKeyDown}
            placeholder="Search meals, medicines, wellness…"
            aria-label="Search the shop"
            autoComplete="off"
            className="w-full pl-11 pr-10 py-3.5 rounded-full border border-black/10 bg-white text-sm text-[#242824] placeholder:text-[#6A716B] focus:outline-none focus:ring-2 focus:ring-[#104D38] focus:border-transparent"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                setSuggestions([]);
                setOpen(false);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full hover:bg-black/5 flex items-center justify-center"
            >
              <X className="w-4 h-4 text-[#6A716B]" />
            </button>
          )}
        </div>
      </form>

      {open && (suggestions.length > 0 || loading) && (
        <div className="absolute z-50 mt-2 w-full rounded-2xl bg-white border border-black/5 shadow-xl overflow-hidden">
          {loading && suggestions.length === 0 ? (
            <div className="px-4 py-4 flex items-center gap-2 text-sm text-[#6A716B]">
              <Spinner /> Searching…
            </div>
          ) : (
            <ul className="max-h-80 overflow-y-auto py-2">
              {suggestions.map((suggestion, index) => (
                <li key={`${suggestion.type}-${suggestion.id}`}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => {
                      setOpen(false);
                      onNavigate?.();
                      router.push(hrefFor(suggestion));
                    }}
                    className={`w-full text-left px-4 py-2.5 flex items-center gap-3 transition-colors ${
                      index === activeIndex ? "bg-[#F8F9F6]" : "hover:bg-[#F8F9F6]"
                    }`}
                  >
                    <span className="w-8 h-8 rounded-lg bg-[#E9F1E8] text-[#104D38] flex items-center justify-center shrink-0">
                      {suggestion.type === "MEAL" ? (
                        <UtensilsCrossed className="w-4 h-4" />
                      ) : (
                        <Pill className="w-4 h-4" />
                      )}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-[#242824] truncate">
                        {suggestion.name}
                      </span>
                      <span className="block text-xs text-[#6A716B]">
                        {suggestion.type === "MEAL" ? "Meal" : "Product"} ·{" "}
                        {formatINR(suggestion.pricePaise)}
                      </span>
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#6A716B] shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
