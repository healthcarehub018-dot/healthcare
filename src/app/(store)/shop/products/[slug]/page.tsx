import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProductBySlug, listProductSlugs } from "@/lib/shop/catalog";
import { Badge, Price, ProductImage } from "@/components/shop/ui";
import { QuantityAddToCart } from "@/components/shop/QuantityAddToCart";
import { pageMetadata } from "@/lib/seo";
import type { Metadata } from "next";

export const revalidate = 60; // ISR — purged on catalog/stock change via src/lib/revalidate.ts

/** Prerender every active product page; unknown slugs render on demand. */
export async function generateStaticParams() {
  const slugs = await listProductSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const product = await getProductBySlug(params.slug);
  if (!product) return { title: "Product Not Found" };
  return pageMetadata({
    title: product.name,
    description:
      product.description ||
      `Pharmacy essential from Suzzmed Healthcare — ${product.name}.`,
    path: `/shop/products/${params.slug}`,
  });
}

export default async function ProductDetailPage({
  params,
}: {
  params: { slug: string };
}) {
  const product = await getProductBySlug(params.slug);
  if (!product) notFound();

  const available =
    product.active &&
    !product.restricted &&
    product.availability === "IN_STOCK" &&
    (!product.manageStock || product.stock > 0);

  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
      <nav className="text-xs font-medium text-[#6A716B] flex items-center gap-2">
        <Link href="/shop" className="hover:text-[#104D38]">Shop</Link>
        <span>/</span>
        <Link href="/shop/medicines" className="hover:text-[#104D38]">Medicines & Products</Link>
        <span>/</span>
        <span className="text-[#242824]">{product.name}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
        <div className="bg-white rounded-3xl overflow-hidden border border-black/5 shadow-sm">
          <ProductImage src={product.image} alt={product.name} className="w-full h-80 sm:h-[420px]" />
        </div>

        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            {product.category && <Badge tone="green">{product.category.name}</Badge>}
            {product.rxRequired ? (
              <Badge tone="amber">Prescription Required</Badge>
            ) : (
              <Badge tone="green">OTC / No Rx Needed</Badge>
            )}
            {available && product.manageStock && product.stock > 0 && product.stock <= 5 && (
              <Badge tone="sand">Only {product.stock} left</Badge>
            )}
            {!available && (
              <Badge tone="gray">
                {product.restricted ? "Not for online sale" : product.stock <= 0 ? "Out of stock" : "Unavailable"}
              </Badge>
            )}
          </div>

          <h1 className="text-3xl sm:text-4xl font-semibold text-[#242824] tracking-tight">
            {product.name}
          </h1>

          {(product.manufacturer || product.packSize) && (
            <p className="text-sm text-[#6A716B]">
              {product.manufacturer && <span>By {product.manufacturer}</span>}
              {product.manufacturer && product.packSize && <span> · </span>}
              {product.packSize && <span>Pack: {product.packSize}</span>}
            </p>
          )}

          <div className="pt-2 flex items-baseline gap-3">
            <Price paise={product.pricePaise} className="text-2xl font-semibold text-[#104D38]" />
            {product.mrpPaise && product.mrpPaise > product.pricePaise && (
              <Price paise={product.mrpPaise} strikethrough className="text-sm text-[#6A716B]" />
            )}
          </div>

          {product.rxRequired && (
            <div className="rounded-2xl bg-[#FEF3DC] border border-[#8F6412]/20 p-4 text-sm text-[#6B4A0C]">
              <p className="font-semibold">Prescription Verification Required</p>
              <p className="mt-1 text-xs leading-relaxed">
                This item requires a valid medical prescription. You will be asked to upload your
                prescription during checkout. Our clinical team will review it before dispatch.
              </p>
            </div>
          )}

          <div className="pt-2">
            <QuantityAddToCart
              itemType="PRODUCT"
              itemId={product.id}
              name={product.name}
              image={product.image}
              pricePaise={product.pricePaise}
              slug={params.slug}
              stock={product.manageStock ? product.stock : null}
              disabled={!available}
              disabledReason={product.restricted ? "Restricted item" : "Currently unavailable"}
            />
          </div>

          {product.description && (
            <div className="pt-4 border-t border-black/5 space-y-2">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#104D38]">
                Product Details
              </h2>
              <p className="text-sm text-[#242824] leading-relaxed whitespace-pre-line">
                {product.description}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
