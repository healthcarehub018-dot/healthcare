import React from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, UtensilsCrossed, Pill, Truck, ShieldCheck, Leaf, ChefHat } from "lucide-react";
import {
  listMeals,
  listProducts,
  getCurrentWeeklyMenu,
  getMealPlans,
  getBestSellers,
} from "@/lib/shop/catalog";
import { getStoreSettings } from "@/lib/shop/settings";
import { formatINR } from "@/lib/shop/money";
import { getFAQs } from "@/lib/data";
import { CatalogCard } from "@/components/shop/CatalogCard";
import { FaqAccordion } from "@/components/marketing/FaqAccordion";
import { SectionHeading, Badge, ShopLinkButton, EmptyState } from "@/components/shop/ui";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Shop Meals & Pharmacy",
  description:
    "Shop nutritionist-designed fresh meals and pharmacy essentials from Suzzmed Healthcare, delivered to your door.",
  path: "/shop",
});

export const revalidate = 60; // ISR — purged on catalog/stock change via src/lib/revalidate.ts

const CATEGORIES = [
  {
    href: "/shop/meals",
    title: "Fresh Meals",
    description: "Chef-prepared, calorie-counted meals delivered on your schedule.",
    icon: UtensilsCrossed,
    image: "/shop/meals/grilled-chicken.webp",
  },
  {
    href: "/shop/medicines",
    title: "Pharmacy",
    description: "Everyday wellness and prescription items, pharmacist-checked.",
    icon: Pill,
    image: "/shop/products/pharmacy-shelf.webp",
  },
  {
    href: "/shop/meals?sort=newest",
    title: "Weekly Menu",
    description: "This week's rotating menu — new dishes every Monday.",
    icon: ChefHat,
    image: "/shop/hero/produce.webp",
  },
];

export default async function ShopHomePage() {
  const [settings, meals, bestSellers, weeklyMenu, mealPlans, faqs] = await Promise.all([
    getStoreSettings(),
    listMeals({ featured: true, pageSize: 4 }),
    getBestSellers(4),
    getCurrentWeeklyMenu(),
    getMealPlans(),
    getFAQs(),
  ]);

  const shopFaqs = faqs.slice(0, 6);

  const heroImage = "/shop/hero/shop-hero.webp";
  const displayMeals = meals.items.slice(0, 4);
  const rxNote = settings.rxEnabled
    ? "Prescription items need a valid prescription and pharmacist approval."
    : null;

  return (
    <div className="bg-[#F8F9F6]">
      {/* ------------------------------------------------------------ Hero */}
      <section className="relative overflow-hidden bg-[#104D38] text-white">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-25"
          style={{ backgroundImage: `url(${heroImage})` }}
          aria-hidden
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#104D38] via-[#104D38]/95 to-[#104D38]/70" aria-hidden />
        <div className="relative max-w-medvi mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24">
          <span className="inline-flex items-center gap-2 text-[11px] font-bold tracking-widest uppercase bg-white/10 border border-white/20 rounded-full px-4 py-1.5 mb-6">
            <Leaf className="w-3.5 h-3.5" /> Meals &amp; Pharmacy
          </span>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight max-w-3xl leading-[1.05]">
            Good food and everyday care, delivered.
          </h1>
          <p className="text-base sm:text-lg text-white/80 mt-5 max-w-2xl leading-relaxed">
            Order freshly prepared meals and pharmacy essentials in one place —
            built by the same care team behind Suzzmed.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ShopLinkButton
              href="/shop/meals"
              variant="white"
              size="lg"
              className="group"
            >
              Shop meals
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </ShopLinkButton>
            <ShopLinkButton
              href="/shop/medicines"
              size="lg"
              className="bg-[#5C775F] hover:bg-[#557359] text-white border border-white/20"
            >
              Browse pharmacy
            </ShopLinkButton>
          </div>

          <dl className="mt-12 grid grid-cols-2 sm:grid-cols-4 gap-4 max-w-3xl">
            {[
              { term: "Delivery", detail: "PIN-code based" },
              { term: "Payments", detail: "UPI & bank transfer" },
              { term: "Rx items", detail: settings.rxEnabled ? "Pharmacist checked" : "Unavailable" },
              { term: "Support", detail: "Human care team" },
            ].map((item) => (
              <div
                key={item.term}
                className="rounded-2xl bg-white/10 border border-white/10 px-4 py-3"
              >
                <dt className="text-[10px] font-bold tracking-widest uppercase text-white/60">
                  {item.term}
                </dt>
                <dd className="text-sm font-semibold mt-1">{item.detail}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="max-w-medvi mx-auto px-4 sm:px-6 lg:px-8">
        {/* ------------------------------------------------------- Categories */}
        <section className="py-14 sm:py-16">
          <SectionHeading
            eyebrow="Shop by need"
            title="Two aisles, one care team"
            description="Meals from our kitchen, pharmacy essentials from our dispensary — one cart, one checkout."
          />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {CATEGORIES.map((category) => (
              <Link
                key={category.href}
                href={category.href}
                className="group relative rounded-3xl overflow-hidden border border-black/5 bg-white shadow-sm hover:shadow-xl transition-all"
              >
                <div className="relative h-44 overflow-hidden bg-gray-100">
                  <Image
                    src={category.image}
                    alt=""
                    fill
                    sizes="(max-width: 640px) 50vw, 33vw"
                    className="object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div className="p-6">
                  <span className="w-10 h-10 rounded-2xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center mb-3">
                    <category.icon className="w-5 h-5" />
                  </span>
                  <h3 className="text-lg font-bold text-[#242824] group-hover:text-[#104D38] transition-colors">
                    {category.title}
                  </h3>
                  <p className="text-sm text-[#6A716B] mt-1.5 leading-relaxed">
                    {category.description}
                  </p>
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#104D38] mt-4">
                    Browse <ArrowRight className="w-4 h-4" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* -------------------------------------------------------- Featured */}
        <section className="pb-14 sm:pb-16">
          <SectionHeading
            eyebrow="Featured"
            title="This week's favourites"
            action={
              <ShopLinkButton href="/shop/meals" variant="outline" size="sm">
                View all meals
              </ShopLinkButton>
            }
          />
          {displayMeals.length === 0 ? (
            <EmptyState
              title="No meals published yet"
              description="Our kitchen menu is being updated. Check back shortly."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {displayMeals.map((meal) => (
                <CatalogCard
                  key={meal.id}
                  item={{
                    type: "MEAL",
                    slug: meal.slug,
                    name: meal.name,
                    image: meal.image,
                    pricePaise: meal.pricePaise,
                    subtitle: "Meal",
                    meta: meal.description,
                    available: meal.availability === "AVAILABLE",
                    unavailableReason:
                      meal.availability === "SOLD_OUT"
                        ? "Sold out"
                        : meal.availability === "PAUSED"
                        ? "Paused"
                        : "Unavailable",
                  }}
                />
              ))}
            </div>
          )}
        </section>

        {/* ------------------------------------------------------- Best sellers */}
        <section className="pb-14 sm:pb-16">
          <SectionHeading
            eyebrow="Popular"
            title="Best sellers"
            description="What Suzzmed customers reorder the most."
            action={
              <ShopLinkButton href="/shop/medicines" variant="outline" size="sm">
                View pharmacy
              </ShopLinkButton>
            }
          />
          {bestSellers.length === 0 ? (
            <EmptyState
              title="Nothing to show yet"
              description="Order history will populate this section automatically."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {bestSellers.map((entry) => {
                const isMeal = entry.itemType === "MEAL";
                return (
                  <CatalogCard
                    key={`${entry.itemType}-${entry.id}`}
                    item={{
                      type: entry.itemType,
                      slug: entry.slug,
                      name: entry.name,
                      image: entry.image ?? null,
                      pricePaise: entry.pricePaise,
                      mrpPaise: isMeal ? null : ((entry as { mrpPaise?: number | null }).mrpPaise ?? null),
                      subtitle: isMeal ? "Meal" : (entry as { requiresPrescription?: boolean }).requiresPrescription ? "Rx" : "Product",
                      meta: isMeal
                        ? (entry as { description?: string }).description
                        : ((entry as { shortDescription?: string | null }).shortDescription ??
                          (entry as { description?: string }).description),
                      available:
                        (entry as { availability?: string }).availability ===
                        (isMeal ? "AVAILABLE" : "IN_STOCK"),
                      sold: entry.sold,
                    }}
                  />
                );
              })}
            </div>
          )}
        </section>

        {/* ------------------------------------------------------ Weekly menu */}
        {weeklyMenu && (
          <section className="pb-14 sm:pb-16">
            <div className="rounded-3xl bg-white border border-black/5 shadow-sm overflow-hidden">
              <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center gap-4 border-b border-black/5">
                <div>
                  <Badge tone="green">This week</Badge>
                  <h2 className="text-2xl font-extrabold text-[#242824] mt-3">
                    {weeklyMenu.title}
                  </h2>
                  <p className="text-sm text-[#6A716B] mt-1">
                    {new Date(weeklyMenu.weekStart).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                    })}
                    {" – "}
                    {new Date(weeklyMenu.weekEnd).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </p>
                </div>
                <div className="sm:ml-auto">
                  <ShopLinkButton href="/shop/meals" variant="outline" size="sm">
                    See the full menu
                  </ShopLinkButton>
                </div>
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 divide-black/5">
                {weeklyMenu.items.slice(0, 6).map((item) => (
                  <li
                    key={`${item.day}-${item.meal.slug}`}
                    className="px-6 py-4 flex items-center gap-3"
                  >
                    <span className="text-[10px] font-bold tracking-widest uppercase text-[#5C775F] w-16 shrink-0">
                      {item.day ?? "—"}
                    </span>
                    <Link
                      href={`/shop/meals/${item.meal.slug}`}
                      className="text-sm font-semibold text-[#242824] hover:text-[#104D38] transition-colors truncate"
                    >
                      {item.meal.name}
                    </Link>
                    <span className="ml-auto text-sm font-bold text-[#104D38] tabular-nums shrink-0">
                      {formatINR(item.meal.pricePaise)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* --------------------------------------------------------- Meal plans */}
        {mealPlans.length > 0 && (
          <section className="pb-14 sm:pb-16">
            <SectionHeading
              eyebrow="Plans"
              title="Meal plans that fit your week"
              description="Subscription-style ordering without lock-in — skip or change any time."
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {mealPlans.map((plan) => (
                <div
                  key={plan.id}
                  className={`rounded-3xl border p-6 sm:p-7 flex flex-col ${
                    plan.featured
                      ? "bg-[#104D38] text-white border-[#104D38] shadow-lg"
                      : "bg-white border-black/5 shadow-sm"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3
                      className={`text-lg font-bold ${plan.featured ? "text-white" : "text-[#242824]"}`}
                    >
                      {plan.name}
                    </h3>
                    {plan.featured && <Badge tone="green" className="bg-white/15 text-white">Popular</Badge>}
                  </div>
                  {plan.schedule && (
                    <p
                      className={`text-sm mt-1.5 ${plan.featured ? "text-white/70" : "text-[#6A716B]"}`}
                    >
                      {plan.schedule}
                    </p>
                  )}
                  <div className="mt-5 flex items-baseline gap-1">
                    <span
                      className={`text-3xl font-extrabold tabular-nums ${
                        plan.featured ? "text-white" : "text-[#104D38]"
                      }`}
                    >
                      {formatINR(plan.pricePaise)}
                    </span>
                    <span className={`text-sm ${plan.featured ? "text-white/70" : "text-[#6A716B]"}`}>
                      / plan
                    </span>
                  </div>
                  <ul className="mt-5 space-y-2 text-sm flex-1">
                    {plan.mealsCount > 0 && (
                      <li className="flex items-center gap-2">
                        <span className={`w-1.5 h-1.5 rounded-full ${plan.featured ? "bg-white/70" : "bg-[#779B7C]"}`} />
                        {plan.mealsCount} meals included
                      </li>
                    )}
                    <li className="flex items-center gap-2">
                      <span className={`w-1.5 h-1.5 rounded-full ${plan.featured ? "bg-white/70" : "bg-[#779B7C]"}`} />
                      Delivered to your PIN code
                    </li>
                  </ul>
                  <div className="mt-6">
                    <ShopLinkButton
                      href="/shop/meals"
                      variant={plan.featured ? "white" : "primary"}
                      size="md"
                      className="w-full"
                    >
                      Start with meals
                    </ShopLinkButton>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ------------------------------------------- FAQ (from CMS) + policies */}
        {shopFaqs.length > 0 && (
          <section className="-mx-4 sm:-mx-6 lg:-mx-8 pb-16">
            <FaqAccordion
              title="Shop questions, answered"
              subtitle="Delivery, payments, prescriptions and returns — managed from the same FAQ editor as the rest of the site."
              faqs={shopFaqs.map((f) => ({
                id: f.id,
                question: f.question,
                answer: f.answer,
                category: f.category,
              }))}
              showCategoryFilters={false}
            />
          </section>
        )}

        <section className="pb-16 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-[#5C775F] mb-4">
            Policies
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm font-semibold">
            <Link href="/faq" className="text-[#104D38] hover:underline">Full FAQ</Link>
            <Link href="/terms" className="text-[#104D38] hover:underline">Terms</Link>
            <Link href="/privacy" className="text-[#104D38] hover:underline">Privacy</Link>
            <Link href="/medical-disclaimer" className="text-[#104D38] hover:underline">Medical disclaimer</Link>
          </div>
        </section>

        {/* ----------------------------------------------------- Trust strip */}
        <section className="pb-16">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {[
              {
                icon: Truck,
                title: "Delivery you can check",
                description:
                  "Enter your PIN code at checkout to see serviceability, fee and minimum order before you pay.",
              },
              {
                icon: ShieldCheck,
                title: "Pharmacist-reviewed Rx",
                description:
                  settings.rxEnabled
                    ? "Prescription items are checked by our pharmacist before an order is confirmed. No automatic approvals."
                    : "Prescription ordering is currently disabled while we complete licence verification.",
              },
              {
                icon: Leaf,
                title: "Clear ingredients",
                description:
                  "Every meal lists its ingredients and dietary labels so you can order with confidence.",
              },
            ].map((item) => (
              <div key={item.title} className="rounded-3xl bg-white border border-black/5 p-6 shadow-sm">
                <span className="w-10 h-10 rounded-2xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center mb-4">
                  <item.icon className="w-5 h-5" />
                </span>
                <h3 className="font-bold text-[#242824]">{item.title}</h3>
                <p className="text-sm text-[#6A716B] mt-1.5 leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
          {rxNote && (
            <p className="text-xs text-[#6A716B] mt-6 text-center">{rxNote}</p>
          )}
        </section>
      </div>
    </div>
  );
}
