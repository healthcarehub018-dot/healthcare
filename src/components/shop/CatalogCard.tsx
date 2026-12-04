"use client";

/**
 * Catalogue card for meals and products.
 * Structurally derived from the existing ProgramCard: same card shell
 * (bg-white rounded-3xl border-black/5 shadow-sm → hover:shadow-xl),
 * same image treatment (object-cover, group-hover:scale-105), same badge
 * placement, same price emphasis in #104D38.
 */
import React from "react";
import Link from "next/link";
import { Badge, Price, ProductImage } from "./ui";
import { AddToCartButton } from "./AddToCartButton";
import type { LineItemType } from "@/lib/shop/types";

export interface CatalogCardItem {
  type: LineItemType;
  slug: string;
  name: string;
  image?: string | null;
  pricePaise: number;
  mrpPaise?: number | null;
  subtitle?: string;
  meta?: React.ReactNode;
  badges?: React.ReactNode;
  available?: boolean;
  unavailableReason?: string;
  sold?: number;
}

export function CatalogCard({
  item,
  href,
  footer,
}: {
  item: CatalogCardItem;
  href?: string;
  footer?: React.ReactNode;
}) {
  const detailHref = href ?? (item.type === "MEAL" ? `/shop/meals/${item.slug}` : `/shop/products/${item.slug}`);
  const available = item.available !== false;

  return (
    <div className="bg-white rounded-3xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 border border-black/5 flex flex-col group">
      <Link href={detailHref} className="relative block">
        <ProductImage
          src={item.image}
          alt={item.name}
          className="h-48 w-full"
          imgClassName="group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute top-4 right-4 flex flex-col items-end gap-1.5">
          {!available && <Badge tone="gray">{item.unavailableReason ?? "Unavailable"}</Badge>}
          {item.badges}
        </div>
        {typeof item.sold === "number" && item.sold > 0 && (
          <div className="absolute top-4 left-4">
            <Badge tone="sand">{item.sold} sold</Badge>
          </div>
        )}
      </Link>

      <div className="p-5 sm:p-6 flex flex-col flex-1">
        {item.subtitle && (
          <span className="text-[11px] font-bold tracking-wider uppercase text-[#6F7770] mb-1.5">
            {item.subtitle}
          </span>
        )}
        <Link href={detailHref}>
          <h3 className="text-lg font-bold text-[#242824] tracking-tight group-hover:text-[#104D38] transition-colors leading-snug">
            {item.name}
          </h3>
        </Link>
        {item.meta && (
          <div className="text-xs text-[#6F7770] mt-2 leading-relaxed">{item.meta}</div>
        )}

        <div className="mt-4 mb-4 flex items-baseline gap-2">
          <Price paise={item.pricePaise} className="text-2xl" />
          {item.mrpPaise && item.mrpPaise > item.pricePaise && (
            <Price paise={item.mrpPaise} strikethrough className="text-sm" />
          )}
        </div>

        <div className="mt-auto">
          {footer ?? (
            <AddToCartButton
              itemType={item.type}
              itemId={item.slug}
              name={item.name}
              image={item.image ?? null}
              pricePaise={item.pricePaise}
              slug={item.slug}
              size="sm"
              disabled={!available}
              disabledReason={item.unavailableReason}
              compact
            />
          )}
        </div>
      </div>
    </div>
  );
}
