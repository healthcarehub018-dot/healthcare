import React from "react";
import Link from "next/link";
import { Pill, Eye, EyeOff } from "lucide-react";
import { prisma } from "@/lib/db";
import { Price, Badge } from "@/components/shop/ui";
import { ShopActionForm } from "@/components/admin/shop/ShopActionForm";
import { toggleProductActive, updateProductStock } from "@/actions/shop";

export const revalidate = 0;

export default async function AdminProductsPage() {
  const products = await prisma.product.findMany({
    orderBy: [{ featured: "desc" }, { sortOrder: "asc" }],
    include: { category: { select: { name: true } } },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/5">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5C775F] block">
            STOREFRONT
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight flex items-center gap-3">
            <Pill className="w-6 h-6 text-[#104D38]" /> Products
          </h1>
          <p className="text-xs sm:text-sm text-[#6A716B] mt-0.5">
            {products.length} product{products.length === 1 ? "" : "s"} — manage stock,
            visibility and online-sale eligibility.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-black/5 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-[#6A716B] border-b border-black/5">
                <th className="px-5 py-3.5">Product</th>
                <th className="px-5 py-3.5">Category</th>
                <th className="px-5 py-3.5 text-right">Price</th>
                <th className="px-5 py-3.5">Stock</th>
                <th className="px-5 py-3.5">Flags</th>
                <th className="px-5 py-3.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5">
              {products.map((product) => (
                <tr key={product.id} className="hover:bg-[#F8F9F6] transition-colors align-top">
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gray-100 overflow-hidden shrink-0">
                        {product.image && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={product.image} alt="" className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-[#242824] truncate">{product.name}</p>
                        <p className="text-xs text-[#6A716B]">
                          {product.brand && `${product.brand} · `}
                          /shop/products/{product.slug}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4 text-[#6A716B]">
                    {product.category?.name ?? "—"}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Price paise={product.pricePaise} className="text-sm" />
                    {product.mrpPaise && product.mrpPaise > product.pricePaise && (
                      <p className="text-[11px] text-[#6A716B] line-through">
                        <Price paise={product.mrpPaise} className="text-[11px] font-normal" />
                      </p>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    {product.manageStock ? (
                      <div className="space-y-1.5">
                        <Badge tone={product.stock > 0 ? "green" : "red"}>
                          {product.stock} in stock
                        </Badge>
                        <ShopActionForm
                          action={updateProductStock.bind(null, product.id)}
                          submitLabel="Set stock"
                          variant="outline"
                          doneLabel="Saved ✓"
                        >
                          <input
                            name="stock"
                            type="number"
                            min={0}
                            defaultValue={product.stock}
                            aria-label={`Stock for ${product.name}`}
                            className="mb-1.5 w-24 rounded-full border border-black/10 px-3 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                          />
                        </ShopActionForm>
                      </div>
                    ) : (
                      <span className="text-xs text-[#6A716B]">Not tracked</span>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex flex-wrap gap-1.5">
                      {product.rxRequired && <Badge tone="amber">Rx</Badge>}
                      {product.restricted && <Badge tone="red">No online sale</Badge>}
                      <Badge tone={product.active ? "green" : "gray"}>
                        {product.active ? "Active" : "Hidden"}
                      </Badge>
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-2 justify-end">
                      <Link
                        href={`/shop/products/${product.slug}`}
                        target="_blank"
                        className="p-2 rounded-full hover:bg-[#E9F1E8] text-[#6A716B] hover:text-[#104D38]"
                        title="View on storefront"
                      >
                        <Eye className="w-4 h-4" />
                      </Link>
                      <ShopActionForm
                        action={toggleProductActive.bind(null, product.id)}
                        submitLabel={product.active ? "Hide" : "Show"}
                        variant={product.active ? "outline" : "primary"}
                        doneLabel="✓"
                      >
                        {product.active ? <EyeOff className="w-0 h-0" /> : null}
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
