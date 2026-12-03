import React from "react";
import Link from "next/link";
import { UtensilsCrossed, Plus, Eye, EyeOff } from "lucide-react";
import { prisma } from "@/lib/db";
import { Price, Badge } from "@/components/shop/ui";
import { ShopActionForm } from "@/components/admin/shop/ShopActionForm";
import { toggleMealActive, setMealAvailability } from "@/actions/shop";

export const revalidate = 0;

const AVAILABILITY_TONES: Record<string, "green" | "red" | "amber" | "gray"> = {
  AVAILABLE: "green",
  SOLD_OUT: "red",
  PAUSED: "amber",
  DRAFT: "gray",
};

export default async function AdminMealsPage() {
  const meals = await prisma.meal.findMany({
    orderBy: [{ featured: "desc" }, { sortOrder: "asc" }],
    include: { category: { select: { name: true } }, _count: { select: { menuItems: true } } },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/5">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#779B7C] block">
            STOREFRONT
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight flex items-center gap-3">
            <UtensilsCrossed className="w-6 h-6 text-[#104D38]" /> Meals
          </h1>
          <p className="text-xs sm:text-sm text-[#6F7770] mt-0.5">
            {meals.length} meal{meals.length === 1 ? "" : "s"} in the catalogue.
          </p>
        </div>
        <span className="text-xs text-[#6F7770] max-w-xs">
          Full meal editing lives in the catalogue seed / database for now;
          toggle visibility and availability here.
        </span>
      </div>

      <div className="bg-white rounded-3xl border border-black/5 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-[#6F7770] border-b border-black/5">
                <th className="px-5 py-3.5">Meal</th>
                <th className="px-5 py-3.5">Category</th>
                <th className="px-5 py-3.5 text-right">Price</th>
                <th className="px-5 py-3.5">Availability</th>
                <th className="px-5 py-3.5">Live</th>
                <th className="px-5 py-3.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5">
              {meals.map((meal) => (
                <tr key={meal.id} className="hover:bg-[#F8F9F6] transition-colors">
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gray-100 overflow-hidden shrink-0">
                        {meal.image && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={meal.image} alt="" className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-[#242824] truncate">{meal.name}</p>
                        <p className="text-xs text-[#6F7770]">
                          /shop/meals/{meal.slug}
                          {meal.featured && (
                            <Badge tone="sand" className="ml-2">
                              Featured
                            </Badge>
                          )}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4 text-[#6F7770]">
                    {meal.category?.name ?? "—"}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Price paise={meal.pricePaise} className="text-sm" />
                  </td>
                  <td className="px-5 py-4">
                    <Badge tone={AVAILABILITY_TONES[meal.availability] ?? "gray"}>
                      {meal.availability.replace("_", " ")}
                    </Badge>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {["AVAILABLE", "SOLD_OUT", "PAUSED"].map((value) =>
                        value === meal.availability ? null : (
                          <ShopActionForm
                            key={value}
                            action={setMealAvailability.bind(null, meal.id, value)}
                            submitLabel={value.replace("_", " ")}
                            variant="outline"
                            className="inline-block"
                            doneLabel="✓"
                          />
                        )
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <Badge tone={meal.active ? "green" : "gray"}>
                      {meal.active ? "Active" : "Hidden"}
                    </Badge>
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-2 justify-end">
                      <Link
                        href={`/shop/meals/${meal.slug}`}
                        target="_blank"
                        className="p-2 rounded-full hover:bg-[#E9F1E8] text-[#6F7770] hover:text-[#104D38]"
                        title="View on storefront"
                      >
                        <Eye className="w-4 h-4" />
                      </Link>
                      <ShopActionForm
                        action={toggleMealActive.bind(null, meal.id)}
                        submitLabel={meal.active ? "Hide" : "Show"}
                        variant={meal.active ? "outline" : "primary"}
                        doneLabel="✓"
                      >
                        {meal.active ? <EyeOff className="w-0 h-0" /> : null}
                      </ShopActionForm>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
