/**
 * Homepage shop section — matches Suzzmed design system exactly.
 * Uses the same card shell, colors, typography, and spacing as the rest of
 * the homepage. Data comes from the live catalogue; falls back gracefully
 * when the shop has no published items yet.
 */
import React from "react";
import Link from "next/link";
import { ArrowRight, UtensilsCrossed, Pill, ShoppingBag } from "lucide-react";
import { getBestSellers, listMeals, listProducts } from "@/lib/shop/catalog";
import { formatINR } from "@/lib/shop/money";

interface ShopItem {
  id: string;
  itemType: "MEAL" | "PRODUCT";
  slug: string;
  name: string;
  image: string | null;
  pricePaise: number;
  subtitle: string;
}

async function getShopShowcase(): Promise<ShopItem[]> {
  const [bestSellers, meals, products] = await Promise.all([
    getBestSellers(4),
    listMeals({ featured: true, pageSize: 2 }),
    listProducts({ featured: true, pageSize: 2 }),
  ]);

  if (bestSellers.length >= 3) {
    return bestSellers.slice(0, 4).map((entry) => ({
      id: entry.id,
      itemType: entry.itemType,
      slug: entry.slug,
      name: entry.name,
      image: entry.image ?? null,
      pricePaise: entry.pricePaise,
      subtitle: entry.itemType === "MEAL" ? "Fresh Meal" : "Pharmacy",
    }));
  }

  const items: ShopItem[] = [
    ...meals.items.slice(0, 2).map((m) => ({
      id: m.id,
      itemType: "MEAL" as const,
      slug: m.slug,
      name: m.name,
      image: m.image ?? null,
      pricePaise: m.pricePaise,
      subtitle: "Fresh Meal",
    })),
    ...products.items.slice(0, 2).map((p) => ({
      id: p.id,
      itemType: "PRODUCT" as const,
      slug: p.slug,
      name: p.name,
      image: p.image ?? null,
      pricePaise: p.pricePaise,
      subtitle: "Pharmacy",
    })),
  ];

  return items.slice(0, 4);
}

export async function ShopSection() {
  const items = await getShopShowcase();

  return (
    <section
      id="shop"
      className="py-20 sm:py-24 bg-white"
      aria-label="Suzzmed shop"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header row */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6 mb-12">
          <div>
            <span className="text-xs font-bold tracking-widest uppercase text-[#104D38] block mb-3">
              Suzzmed Shop
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#242824] leading-tight max-w-xl">
              Fresh meals &amp; pharmacy,{" "}
              <span
                className="relative inline-block"
                aria-hidden="false"
              >
                <span className="relative z-10">delivered to you.</span>
                <span
                  className="absolute inset-x-0 bottom-1 h-3 -z-10 opacity-30 rounded-sm"
                  style={{ background: "#2E936F" }}
                  aria-hidden
                />
              </span>
            </h2>
            <p className="mt-4 text-base text-[#6F7770] leading-relaxed max-w-2xl">
              Order chef-prepared, calorie-counted meals and pharmacist-checked
              essentials in one cart — the same care team, one checkout.
            </p>
          </div>
          <Link
            href="/shop"
            className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[#104D38] hover:bg-[#175840] text-white text-sm font-bold shadow-md hover:shadow-lg transition-all group shrink-0"
          >
            <ShoppingBag className="w-4 h-4" />
            Explore Shop
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>

        {/* Category pills */}
        <div className="flex flex-wrap gap-3 mb-10">
          {[
            { href: "/shop/meals", label: "Fresh Meals", Icon: UtensilsCrossed },
            { href: "/shop/medicines", label: "Pharmacy", Icon: Pill },
          ].map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#F8F9F6] border border-black/5 text-sm font-semibold text-[#242824] hover:border-[#104D38]/40 hover:text-[#104D38] transition-all"
            >
              <Icon className="w-4 h-4 text-[#104D38]" />
              {label}
            </Link>
          ))}
        </div>

        {/* Product grid */}
        {items.length > 0 ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
              {items.map((item) => {
                const href =
                  item.itemType === "MEAL"
                    ? `/shop/meals/${item.slug}`
                    : `/shop/products/${item.slug}`;
                return (
                  <Link
                    key={`${item.itemType}-${item.id}`}
                    href={href}
                    className="group bg-white rounded-3xl overflow-hidden border border-black/5 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col"
                  >
                    <div className="relative h-48 overflow-hidden bg-[#E9F1E8]">
                      {item.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.image}
                          alt={item.name}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#104D38]/30">
                          {item.itemType === "MEAL" ? (
                            <UtensilsCrossed className="w-12 h-12" />
                          ) : (
                            <Pill className="w-12 h-12" />
                          )}
                        </div>
                      )}
                      <div className="absolute top-3 left-3">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wider uppercase px-3 py-1 rounded-full bg-[#E9F1E8] text-[#104D38]">
                          {item.subtitle}
                        </span>
                      </div>
                    </div>
                    <div className="p-5 flex flex-col flex-1">
                      <h3 className="text-base font-bold text-[#242824] group-hover:text-[#104D38] transition-colors leading-snug line-clamp-2">
                        {item.name}
                      </h3>
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <span className="text-lg font-extrabold text-[#104D38] tabular-nums">
                          {formatINR(item.pricePaise)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#104D38] opacity-0 group-hover:opacity-100 transition-opacity">
                          View <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>

            <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                href="/shop"
                className="inline-flex items-center gap-2 px-8 py-4 rounded-full bg-[#104D38] hover:bg-[#175840] text-white text-sm font-bold shadow-md hover:shadow-lg transition-all group"
              >
                <ShoppingBag className="w-4 h-4" />
                Explore the full shop
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/shop/meals"
                className="inline-flex items-center gap-2 px-8 py-4 rounded-full bg-white border border-black/10 text-[#242824] text-sm font-semibold hover:border-[#104D38]/40 hover:text-[#104D38] transition-all"
              >
                <UtensilsCrossed className="w-4 h-4" />
                Browse all meals
              </Link>
            </div>
          </>
        ) : (
          /* Empty state — shop not configured yet */
          <div className="rounded-3xl bg-[#F8F9F6] border border-black/5 py-16 px-8 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center mx-auto mb-5">
              <ShoppingBag className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-[#242824]">Shop coming soon</h3>
            <p className="text-sm text-[#6F7770] mt-2 max-w-sm mx-auto">
              Fresh meals and pharmacy essentials are on the way. Check back shortly.
            </p>
            <Link
              href="/shop"
              className="inline-flex items-center gap-2 mt-6 px-7 py-3.5 rounded-full bg-[#104D38] hover:bg-[#175840] text-white text-sm font-bold shadow-md transition-all"
            >
              Go to Shop
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
