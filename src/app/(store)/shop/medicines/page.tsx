import React from "react";
import { AlertTriangle } from "lucide-react";
import { listProducts, getProductCategories } from "@/lib/shop/catalog";
import { getStoreSettings } from "@/lib/shop/settings";
import { CatalogCard } from "@/components/shop/CatalogCard";
import { EmptyState, SectionHeading, FilterPill, ShopLinkButton, Badge } from "@/components/shop/ui";
import { Pagination } from "@/components/shop/Pagination";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Pharmacy",
  description:
    "Browse pharmacy essentials and wellness products with transparent pricing and home delivery.",
  path: "/shop/medicines",
});

export const dynamic = "force-dynamic";

const SORTS = [
  { value: "featured", label: "Featured" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "newest", label: "Newest" },
  { value: "name", label: "Name A–Z" },
];

interface SearchParams {
  q?: string;
  category?: string;
  rx?: string;
  sort?: string;
  page?: string;
}

function buildHref(params: SearchParams, patch: Partial<SearchParams>): string {
  const merged: SearchParams = { ...params, ...patch };
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) {
    if (!value) continue;
    if (key === "page" && value === "1") continue;
    search.set(key, value);
  }
  const qs = search.toString();
  return `/shop/medicines${qs ? `?${qs}` : ""}`;
}

export default async function MedicinesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [settings, categories] = await Promise.all([
    getStoreSettings(),
    getProductCategories(),
  ]);

  const page = Math.max(Number.parseInt(searchParams.page ?? "1", 10) || 1, 1);
  const products = await listProducts({
    q: searchParams.q || undefined,
    category: searchParams.category || undefined,
    rxRequired: searchParams.rx === "1" ? true : undefined,
    sort: (searchParams.sort as "featured") || "featured",
    page,
    pageSize: 12,
  });

  return (
    <div className="bg-[#F8F9F6]">
      <section className="bg-white border-b border-black/5">
        <div className="max-w-medvi mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <SectionHeading
            eyebrow="Pharmacy"
            title="Everyday pharmacy"
            description="Wellness essentials and prescription items, dispensed with the same care as our clinic. Prescription orders are checked by our pharmacist before dispatch."
            className="mb-0"
          />
          {!settings.rxEnabled && (
            <div className="mt-6 rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3 max-w-3xl">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <p className="text-sm text-amber-900">
                Prescription ordering is temporarily disabled while we complete
                licence verification. Over-the-counter items remain available.
              </p>
            </div>
          )}
        </div>
      </section>

      <div className="max-w-medvi mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        <div className="flex flex-col lg:flex-row lg:items-center gap-4 mb-6">
          <form action="/shop/medicines" method="GET" className="flex-1 max-w-md">
            <input
              type="search"
              name="q"
              defaultValue={searchParams.q ?? ""}
              placeholder="Search medicines, wellness…"
              aria-label="Search medicines"
              className="w-full px-4 py-3 rounded-full border border-black/10 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
            />
            {searchParams.category && (
              <input type="hidden" name="category" value={searchParams.category} />
            )}
          </form>
          <form action="/shop/medicines" method="GET" className="shrink-0">
            <select
              name="sort"
              defaultValue={searchParams.sort ?? "featured"}
              aria-label="Sort products"
              className="px-4 py-3 rounded-full border border-black/10 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#104D38]"
            >
              {SORTS.map((sort) => (
                <option key={sort.value} value={sort.value}>
                  {sort.label}
                </option>
              ))}
            </select>
            {searchParams.q && <input type="hidden" name="q" value={searchParams.q} />}
            {searchParams.category && (
              <input type="hidden" name="category" value={searchParams.category} />
            )}
          </form>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 mb-3">
          <FilterPill active={!searchParams.category} href={buildHref(searchParams, { category: "", page: "1" })}>
            All
          </FilterPill>
          {categories.map((category) => (
            <FilterPill
              key={category.slug}
              active={searchParams.category === category.slug}
              href={buildHref(searchParams, { category: category.slug, page: "1" })}
            >
              {category.name}
            </FilterPill>
          ))}
        </div>

        <div className="flex items-center gap-2 pb-1 mb-8">
          <span className="text-xs font-bold uppercase tracking-wider text-[#6A716B] shrink-0 pr-1">
            Type
          </span>
          <FilterPill active={!searchParams.rx} href={buildHref(searchParams, { rx: "", page: "1" })}>
            All
          </FilterPill>
          <FilterPill active={searchParams.rx === "1"} href={buildHref(searchParams, { rx: "1", page: "1" })}>
            Prescription only
          </FilterPill>
        </div>

        {products.items.length === 0 ? (
          <EmptyState
            title="No products match those filters"
            description="Try a different category or search term."
            action={
              <ShopLinkButton href="/shop/medicines" variant="outline">
                Clear filters
              </ShopLinkButton>
            }
          />
        ) : (
          <>
            <p className="text-sm text-[#6A716B] mb-5" aria-live="polite">
              {products.total} product{products.total === 1 ? "" : "s"}
              {searchParams.q ? ` for “${searchParams.q}”` : ""}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {products.items.map((product) => {
                const inStock =
                  product.availability === "IN_STOCK" &&
                  (!product.manageStock || product.stock > 0);
                const available = inStock && settings.enabled && !product.restricted;
                const reason = product.restricted
                  ? "Not sold online"
                  : !settings.enabled
                  ? "Store paused"
                  : !inStock
                  ? "Out of stock"
                  : "Unavailable";
                return (
                  <CatalogCard
                    key={product.id}
                    item={{
                      type: "PRODUCT",
                      slug: product.slug,
                      name: product.name,
                      image: product.image,
                      pricePaise: product.pricePaise,
                      mrpPaise: product.mrpPaise,
                      subtitle: product.category?.name ?? product.brand ?? "Product",
                      meta: [
                        product.brand,
                        product.strength,
                        product.dosageForm,
                        product.packSize,
                      ]
                        .filter(Boolean)
                        .join(" · "),
                      available,
                      unavailableReason: reason,
                      badges: product.rxRequired ? (
                        <Badge tone="amber">Rx</Badge>
                      ) : undefined,
                    }}
                  />
                );
              })}
            </div>

            <Pagination
              page={products.page}
              totalPages={products.totalPages}
              hrefFor={(target) => buildHref(searchParams, { page: String(target) })}
            />
          </>
        )}

        <div className="mt-12 rounded-3xl bg-white border border-black/5 p-6 sm:p-8">
          <h2 className="font-bold text-[#242824]">How pharmacy ordering works</h2>
          <ol className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm text-[#6A716B]">
            <li className="rounded-2xl bg-[#F8F9F6] p-4">
              <span className="block text-[10px] font-bold tracking-widest uppercase text-[#104D38] mb-1.5">
                Step 1
              </span>
              Add items to your cart and check out with your PIN code.
            </li>
            <li className="rounded-2xl bg-[#F8F9F6] p-4">
              <span className="block text-[10px] font-bold tracking-widest uppercase text-[#104D38] mb-1.5">
                Step 2
              </span>
              Prescription items: upload your prescription and pay via UPI or bank transfer.
            </li>
            <li className="rounded-2xl bg-[#F8F9F6] p-4">
              <span className="block text-[10px] font-bold tracking-widest uppercase text-[#104D38] mb-1.5">
                Step 3
              </span>
              Our pharmacist reviews the prescription and payment, then confirms your order.
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}
