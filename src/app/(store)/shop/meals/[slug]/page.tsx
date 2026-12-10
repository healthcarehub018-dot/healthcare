import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getMealBySlug, listMealSlugs, parseJsonArray } from "@/lib/shop/catalog";
import { Badge, Price, ProductImage } from "@/components/shop/ui";
import { QuantityAddToCart } from "@/components/shop/QuantityAddToCart";
import { pageMetadata } from "@/lib/seo";
import type { Metadata } from "next";

export const revalidate = 60; // ISR — purged on catalog/stock change via src/lib/revalidate.ts

/** Prerender every active meal page; unknown slugs render on demand. */
export async function generateStaticParams() {
  const slugs = await listMealSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const meal = await getMealBySlug(params.slug);
  if (!meal) return { title: "Meal Not Found" };
  return pageMetadata({
    title: meal.name,
    description:
      meal.description ||
      `Fresh, nutritionist-designed meal from Suzzmed — ${meal.name}.`,
    path: `/shop/meals/${params.slug}`,
  });
}

export default async function MealDetailPage({
  params,
}: {
  params: { slug: string };
}) {
  const meal = await getMealBySlug(params.slug);
  if (!meal) notFound();

  const tags = parseJsonArray(meal.dietaryLabels);
  const allergens = parseJsonArray(meal.allergens);
  const ingredients = parseJsonArray(meal.ingredients);
  const available = meal.active && meal.availability === "AVAILABLE";

  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
      <nav className="text-xs font-medium text-[#6A716B] flex items-center gap-2">
        <Link href="/shop" className="hover:text-[#104D38]">Shop</Link>
        <span>/</span>
        <Link href="/shop/meals" className="hover:text-[#104D38]">Meals</Link>
        <span>/</span>
        <span className="text-[#242824]">{meal.name}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
        <div className="bg-white rounded-3xl overflow-hidden border border-black/5 shadow-sm">
          <ProductImage src={meal.image} alt={meal.name} className="w-full h-80 sm:h-[420px]" />
        </div>

        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            {meal.category && <Badge tone="green">{meal.category.name}</Badge>}
            {tags.map((t) => (
              <Badge key={t} tone="sand">{t}</Badge>
            ))}
            {!available && (
              <Badge tone="gray">{meal.availability === "SOLD_OUT" ? "Sold out" : "Unavailable"}</Badge>
            )}
          </div>

          <h1 className="text-3xl sm:text-4xl font-semibold text-[#242824] tracking-tight">
            {meal.name}
          </h1>

          {meal.servingSize && (
            <p className="text-sm text-[#6A716B]">Serving: {meal.servingSize}</p>
          )}

          <div className="pt-2">
            <Price paise={meal.pricePaise} className="text-2xl font-semibold text-[#104D38]" />
          </div>

          {(meal.calories || meal.proteinG || meal.carbsG || meal.fatG) && (
            <div className="grid grid-cols-4 gap-3 bg-white rounded-2xl p-4 border border-black/5">
              <div className="text-center">
                <div className="text-lg font-semibold text-[#104D38]">{meal.calories ?? "—"}</div>
                <div className="text-[11px] uppercase tracking-wider text-[#6A716B]">Calories</div>
              </div>
              <div className="text-center">
                <div className="text-lg font-semibold text-[#242824]">{meal.proteinG ? `${meal.proteinG}g` : "—"}</div>
                <div className="text-[11px] uppercase tracking-wider text-[#6A716B]">Protein</div>
              </div>
              <div className="text-center">
                <div className="text-lg font-semibold text-[#242824]">{meal.carbsG ? `${meal.carbsG}g` : "—"}</div>
                <div className="text-[11px] uppercase tracking-wider text-[#6A716B]">Carbs</div>
              </div>
              <div className="text-center">
                <div className="text-lg font-semibold text-[#242824]">{meal.fatG ? `${meal.fatG}g` : "—"}</div>
                <div className="text-[11px] uppercase tracking-wider text-[#6A716B]">Fats</div>
              </div>
            </div>
          )}

          <div className="pt-2">
            <QuantityAddToCart
              itemType="MEAL"
              itemId={meal.id}
              name={meal.name}
              image={meal.image}
              pricePaise={meal.pricePaise}
              slug={params.slug}
              stock={null}
              disabled={!available}
              disabledReason="Currently unavailable"
            />
          </div>

          {meal.description && (
            <div className="pt-4 border-t border-black/5 space-y-2">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#104D38]">
                About this meal
              </h2>
              <p className="text-sm text-[#242824] leading-relaxed whitespace-pre-line">
                {meal.description}
              </p>
            </div>
          )}

          {ingredients.length > 0 && (
            <div className="pt-4 border-t border-black/5 space-y-2">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#104D38]">
                Ingredients
              </h2>
              <p className="text-sm text-[#6A716B]">{ingredients.join(", ")}</p>
            </div>
          )}

          {allergens.length > 0 && (
            <div className="pt-4 border-t border-black/5 space-y-2">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#8F6412]">
                Allergens
              </h2>
              <div className="flex flex-wrap gap-2">
                {allergens.map((a) => (
                  <Badge key={a} tone="amber">{a}</Badge>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
