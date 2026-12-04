import React from "react";
import { listMeals, getMealCategories } from "@/lib/shop/catalog";
import { getStoreSettings } from "@/lib/shop/settings";
import { CatalogCard } from "@/components/shop/CatalogCard";
import { EmptyState, SectionHeading, FilterPill, ShopLinkButton } from "@/components/shop/ui";
import { Pagination } from "@/components/shop/Pagination";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Fresh Meals",
  description:
    "Browse fresh, nutritionist-designed meals with full nutrition information — prepared for your health goals.",
  path: "/shop/meals",
});

export const dynamic = "force-dynamic";

const DIETS = ["Vegetarian", "High Protein", "Low Carb", "Vegan", "Gluten Free"];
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
  diet?: string;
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
  return `/shop/meals${qs ? `?${qs}` : ""}`;
}

export default async function MealsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [settings, categories] = await Promise.all([
    getStoreSettings(),
    getMealCategories(),
  ]);

  const page = Math.max(Number.parseInt(searchParams.page ?? "1", 10) || 1, 1);
  const meals = await listMeals({
    q: searchParams.q || undefined,
    category: searchParams.category || undefined,
    diet: searchParams.diet || undefined,
    sort: (searchParams.sort as "featured") || "featured",
    page,
    pageSize: 12,
  });

  return (
    <div className="bg-[#F8F9F6]">
      {/* Page head */}
      <section className="bg-white border-b border-black/5">
        <div className="max-w-medvi mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <SectionHeading
            eyebrow="Kitchen"
            title="Fresh meals"
            description="Calorie-counted, chef-prepared meals. Ingredients and allergens are listed on every dish — order one meal or plan your whole week."
            className="mb-0"
          />
        </div>
      </section>

      <div className="max-w-medvi mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {/* Search + sort */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-4 mb-6">
          <form action="/shop/meals" method="GET" className="flex-1 max-w-md">
            <input
              type="search"
              name="q"
              defaultValue={searchParams.q ?? ""}
              placeholder="Search meals, ingredients…"
              aria-label="Search meals"
              className="w-full px-4 py-3 rounded-full border border-black/10 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
            />
            {searchParams.category && (
              <input type="hidden" name="category" value={searchParams.category} />
            )}
            {searchParams.diet && <input type="hidden" name="diet" value={searchParams.diet} />}
          </form>

          <form action="/shop/meals" method="GET" className="shrink-0">
            <select
              name="sort"
              defaultValue={searchParams.sort ?? "featured"}
              aria-label="Sort meals"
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
            {searchParams.diet && <input type="hidden" name="diet" value={searchParams.diet} />}
          </form>
        </div>

        {/* Category pills */}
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

        {/* Diet pills */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 mb-8">
          <span className="text-xs font-bold uppercase tracking-wider text-[#6F7770] shrink-0 pr-1">
            Diet
          </span>
          <FilterPill active={!searchParams.diet} href={buildHref(searchParams, { diet: "", page: "1" })}>
            Any
          </FilterPill>
          {DIETS.map((diet) => (
            <FilterPill
              key={diet}
              active={searchParams.diet === diet}
              href={buildHref(searchParams, { diet, page: "1" })}
            >
              {diet}
            </FilterPill>
          ))}
        </div>

        {/* Results */}
        {meals.items.length === 0 ? (
          <EmptyState
            title="No meals match those filters"
            description="Try a different category, diet or search term."
            action={
              <ShopLinkButton href="/shop/meals" variant="outline">
                Clear filters
              </ShopLinkButton>
            }
          />
        ) : (
          <>
            <p className="text-sm text-[#6F7770] mb-5" aria-live="polite">
              {meals.total} meal{meals.total === 1 ? "" : "s"}
              {searchParams.q ? ` for “${searchParams.q}”` : ""}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {meals.items.map((meal) => {
                const available = meal.availability === "AVAILABLE" && settings.enabled;
                return (
                  <CatalogCard
                    key={meal.id}
                    item={{
                      type: "MEAL",
                      slug: meal.slug,
                      name: meal.name,
                      image: meal.image,
                      pricePaise: meal.pricePaise,
                      subtitle: meal.category?.name ?? "Meal",
                      meta: [
                        meal.calories != null ? `${meal.calories} kcal` : null,
                        meal.servingSize,
                        meal.dietaryLabels.slice(0, 2).join(" · ") || null,
                      ]
                        .filter(Boolean)
                        .join(" · "),
                      available,
                      unavailableReason:
                        meal.availability === "SOLD_OUT"
                          ? "Sold out"
                          : !settings.enabled
                          ? "Store paused"
                          : "Unavailable",
                    }}
                  />
                );
              })}
            </div>

            <Pagination
              page={meals.page}
              totalPages={meals.totalPages}
              hrefFor={(target) => buildHref(searchParams, { page: String(target) })}
            />
          </>
        )}
      </div>
    </div>
  );
}
