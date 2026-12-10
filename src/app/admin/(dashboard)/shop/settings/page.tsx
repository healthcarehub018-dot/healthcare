import React from "react";
import { Settings, AlertTriangle } from "lucide-react";
import { getStoreSettings } from "@/lib/shop/settings";
import { ShopActionForm } from "@/components/admin/shop/ShopActionForm";
import { saveStoreSettings } from "@/actions/shop";

export const revalidate = 0;

const inputClass =
  "w-full rounded-xl border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]";

export default async function AdminStoreSettingsPage() {
  const settings = await getStoreSettings();

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="pb-6 border-b border-black/5">
        <span className="text-xs font-bold uppercase tracking-widest text-[#5C775F] block">
          STOREFRONT
        </span>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight flex items-center gap-3">
          <Settings className="w-6 h-6 text-[#104D38]" /> Store settings
        </h1>
        <p className="text-xs sm:text-sm text-[#6A716B] mt-0.5">
          Availability switches, payment instructions shown at checkout, and order
          thresholds.
        </p>
      </div>

      {!settings.rxEnabled && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <p className="text-sm text-amber-900">
            Prescription ordering is <strong>disabled</strong>. Rx products stay
            visible but cannot be checked out until you re-enable this.
          </p>
        </div>
      )}

      <ShopActionForm
        action={saveStoreSettings}
        submitLabel="Save settings"
        doneLabel="Saved ✓"
        className="space-y-6"
      >
        {/* Availability */}
        <section className="bg-white rounded-3xl border border-black/5 shadow-sm p-6 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#242824]">
            Availability
          </h2>
          <div className="flex flex-wrap gap-6 text-sm font-semibold text-[#242824]">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="enabled"
                value="true"
                defaultChecked={settings.enabled}
              />
              Storefront enabled
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="rxEnabled"
                value="true"
                defaultChecked={settings.rxEnabled}
              />
              Prescription (Rx) checkout enabled
            </label>
          </div>
          <p className="text-xs text-[#6A716B]">
            Disable Rx only if the drug licence lapses — orders containing
            prescription items will be blocked at checkout.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                Delivery days
              </label>
              <input
                name="deliveryDays"
                defaultValue={settings.deliveryDays}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                Order cutoff time
              </label>
              <input
                name="cutoffTime"
                defaultValue={settings.cutoffTime}
                placeholder="18:00"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                Minimum order (paise)
              </label>
              <input
                name="minOrderPaise"
                type="number"
                min={0}
                defaultValue={settings.minOrderPaise}
                className={inputClass}
              />
            </div>
          </div>
        </section>

        {/* Payment details */}
        <section className="bg-white rounded-3xl border border-black/5 shadow-sm p-6 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#242824]">
            Manual payment details
          </h2>
          <p className="text-xs text-[#6A716B]">
            Shown to the customer on the order confirmation screen after checkout.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                UPI ID
              </label>
              <input
                name="paymentUpiId"
                defaultValue={settings.paymentUpiId}
                placeholder="name@bank"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                Support phone
              </label>
              <input
                name="supportPhone"
                defaultValue={settings.supportPhone}
                placeholder="+91…"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                WhatsApp order number
              </label>
              <input
                name="whatsappNumber"
                defaultValue={settings.whatsappNumber}
                placeholder="916386520232"
                className={inputClass}
              />
              <p className="text-[11px] text-[#6A716B] mt-1.5">
                After checkout customers are redirected here with their full order
                pre-filled. Digits with country code (e.g. 91XXXXXXXXXX).
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                Bank name
              </label>
              <input
                name="paymentBankName"
                defaultValue={settings.paymentBankName}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                Account number
              </label>
              <input
                name="paymentAccount"
                defaultValue={settings.paymentAccount}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                IFSC
              </label>
              <input
                name="paymentIfsc"
                defaultValue={settings.paymentIfsc}
                className={inputClass}
              />
            </div>
          </div>
        </section>
      </ShopActionForm>
    </div>
  );
}
