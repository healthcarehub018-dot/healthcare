import React from "react";
import { Truck, Ticket, Plus } from "lucide-react";
import { prisma } from "@/lib/db";
import { Price, Badge, EmptyState } from "@/components/shop/ui";
import { ShopActionForm } from "@/components/admin/shop/ShopActionForm";
import {
  saveDeliveryZone,
  toggleDeliveryZone,
  saveDiscount,
  toggleDiscount,
} from "@/actions/shop";

export const revalidate = 0;

export default async function AdminDeliveryPage() {
  const [zones, discounts] = await Promise.all([
    prisma.deliveryZone.findMany({ orderBy: { pincode: "asc" } }),
    prisma.discount.findMany({ orderBy: [{ active: "desc" }, { code: "asc" }] }),
  ]);

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-black/5">
        <span className="text-xs font-bold uppercase tracking-widest text-[#779B7C] block">
          STOREFRONT
        </span>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight">
          Delivery &amp; Discounts
        </h1>
        <p className="text-xs sm:text-sm text-[#6F7770] mt-0.5">
          PIN-code serviceability, fees, minimum order values and coupon codes.
        </p>
      </div>

      {/* ------------------------------------------------------ Delivery zones */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[#242824] flex items-center gap-2">
          <Truck className="w-5 h-5 text-[#104D38]" /> Delivery zones
        </h2>

        <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-5">
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#242824] mb-3">
            Add / update a zone
          </h3>
          <ShopActionForm
            action={saveDeliveryZone}
            submitLabel="Save zone"
            doneLabel="Saved ✓"
            className="space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                name="pincode"
                required
                maxLength={6}
                placeholder="PIN code *"
                className="rounded-xl border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
              <input
                name="area"
                placeholder="Area / city label"
                className="rounded-xl border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
              <input
                name="deliveryFeePaise"
                type="number"
                min={0}
                required
                placeholder="Fee (paise) * e.g. 4900"
                className="rounded-xl border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
              <input
                name="minOrderPaise"
                type="number"
                min={0}
                placeholder="Min order (paise)"
                className="rounded-xl border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
              <input
                name="etaDays"
                type="number"
                min={1}
                placeholder="ETA (days)"
                className="rounded-xl border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
              <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-[#242824]">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" name="active" value="true" defaultChecked /> Active
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" name="mealsEnabled" value="true" defaultChecked /> Meals
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" name="medicinesEnabled" value="true" defaultChecked />{" "}
                  Pharmacy
                </label>
              </div>
            </div>
          </ShopActionForm>
        </div>

        {zones.length === 0 ? (
          <EmptyState
            title="No delivery zones"
            description="Add a PIN code to make the storefront serviceable there."
          />
        ) : (
          <div className="bg-white rounded-3xl border border-black/5 shadow-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-[#6F7770] border-b border-black/5">
                  <th className="px-5 py-3.5">PIN</th>
                  <th className="px-5 py-3.5">Area</th>
                  <th className="px-5 py-3.5 text-right">Fee</th>
                  <th className="px-5 py-3.5 text-right">Min order</th>
                  <th className="px-5 py-3.5">ETA</th>
                  <th className="px-5 py-3.5">Sells</th>
                  <th className="px-5 py-3.5">Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {zones.map((zone) => (
                  <tr key={zone.pincode} className="hover:bg-[#F8F9F6] transition-colors">
                    <td className="px-5 py-4 font-mono font-bold text-[#242824]">
                      {zone.pincode}
                    </td>
                    <td className="px-5 py-4 text-[#6F7770]">{zone.area ?? "—"}</td>
                    <td className="px-5 py-4 text-right">
                      <Price paise={zone.deliveryFeePaise} className="text-sm" />
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Price paise={zone.minOrderPaise} className="text-sm" />
                    </td>
                    <td className="px-5 py-4 text-[#6F7770]">{zone.etaDays} d</td>
                    <td className="px-5 py-4">
                      <div className="flex gap-1.5">
                        {zone.mealsEnabled && <Badge tone="green">Meals</Badge>}
                        {zone.medicinesEnabled && <Badge tone="sand">Rx</Badge>}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <ShopActionForm
                        action={toggleDeliveryZone.bind(null, zone.pincode)}
                        submitLabel={zone.active ? "Active" : "Paused"}
                        variant={zone.active ? "success" : "outline"}
                        doneLabel="✓"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ----------------------------------------------------------- Discounts */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[#242824] flex items-center gap-2">
          <Ticket className="w-5 h-5 text-[#104D38]" /> Discount codes
        </h2>

        <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-5">
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#242824] mb-3">
            Create / update a code
          </h3>
          <ShopActionForm
            action={saveDiscount}
            submitLabel="Save discount"
            doneLabel="Saved ✓"
            className="space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                name="code"
                required
                maxLength={32}
                placeholder="CODE (e.g. SAVE10) *"
                className="uppercase rounded-xl border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
              <select
                name="type"
                defaultValue="PERCENT"
                className="rounded-xl border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              >
                <option value="PERCENT">% off</option>
                <option value="FLAT">Flat ₹ off (paise)</option>
              </select>
              <input
                name="value"
                type="number"
                min={1}
                required
                placeholder="Value * (% or paise)"
                className="rounded-xl border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
              <input
                name="minOrderPaise"
                type="number"
                min={0}
                placeholder="Min order (paise)"
                className="rounded-xl border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
              <input
                name="maxUses"
                type="number"
                min={1}
                placeholder="Max uses (blank = unlimited)"
                className="rounded-xl border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
              <input
                name="startsAt"
                type="date"
                className="rounded-xl border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
              <input
                name="endsAt"
                type="date"
                className="rounded-xl border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
              />
              <label className="flex items-center gap-2 text-xs font-semibold text-[#242824]">
                <input type="checkbox" name="active" value="true" defaultChecked /> Active
              </label>
            </div>
          </ShopActionForm>
        </div>

        {discounts.length === 0 ? (
          <EmptyState title="No discount codes" description="Create one above." />
        ) : (
          <div className="bg-white rounded-3xl border border-black/5 shadow-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-[#6F7770] border-b border-black/5">
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Value</th>
                  <th className="px-5 py-3.5 text-right">Used</th>
                  <th className="px-5 py-3.5">Window</th>
                  <th className="px-5 py-3.5">Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {discounts.map((discount) => (
                  <tr key={discount.code} className="hover:bg-[#F8F9F6] transition-colors">
                    <td className="px-5 py-4 font-mono font-bold text-[#242824]">
                      {discount.code}
                    </td>
                    <td className="px-5 py-4 text-[#242824]">
                      {discount.type === "PERCENT"
                        ? `${discount.value}% off`
                        : `${discount.value} paise off`}
                      {discount.minOrderPaise > 0 && (
                        <span className="text-xs text-[#6F7770]">
                          {" "}
                          · min <Price paise={discount.minOrderPaise} className="text-xs font-normal" />
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right text-[#6F7770]">
                      {discount.usedCount}
                      {discount.maxUses ? ` / ${discount.maxUses}` : ""}
                    </td>
                    <td className="px-5 py-4 text-xs text-[#6F7770]">
                      {discount.startsAt
                        ? new Date(discount.startsAt).toLocaleDateString("en-IN")
                        : "anytime"}
                      {" – "}
                      {discount.endsAt
                        ? new Date(discount.endsAt).toLocaleDateString("en-IN")
                        : "no expiry"}
                    </td>
                    <td className="px-5 py-4">
                      <ShopActionForm
                        action={toggleDiscount.bind(null, discount.code)}
                        submitLabel={discount.active ? "Active" : "Paused"}
                        variant={discount.active ? "success" : "outline"}
                        doneLabel="✓"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
