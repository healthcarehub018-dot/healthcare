"use client";

/**
 * Checkout — 6-step wizard:
 *   1. Cart review        2. Contact & address      3. Serviceability (PIN + discount)
 *   4. Prescription       5. Payment method         6. Review & place order
 * Step 4 shows "Not required" for carts without Rx items but stays in the
 * sequence so the flow is always six steps.
 *
 * Money is never computed here: the quote comes from /api/shop/quote and the
 * final order total is re-derived server-side by /api/checkout.
 */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useCart } from "@/components/shop/CartProvider";
import { Badge, EmptyState, Price, SectionHeading, ShopButton } from "@/components/shop/ui";
import {
  CheckCircle2,
  Upload,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  ShoppingCart,
  MapPin,
  Truck,
  FileText,
  CreditCard,
  ClipboardCheck,
  MessageCircle,
} from "lucide-react";

interface QuoteResult {
  serviceable: boolean;
  delivery?: {
    deliveryFeePaise: number;
    minOrderPaise: number;
    etaDays?: number | null;
    area?: string | null;
  };
  totals?: {
    subtotalPaise: number;
    discountPaise: number;
    deliveryFeePaise: number;
    totalPaise: number;
  };
  discount?: { valid: boolean; reason?: string; discountPaise: number };
  error?: string;
}

interface CreatedOrder {
  id: string;
  orderNumber: string;
  status: string;
  totalPaise: number;
  paymentMethod?: string;
  paymentInstructions?: {
    upiId?: string;
    bankDetails?: string;
    whatsappNumber?: string;
  };
  /** Pre-filled wa.me link carrying the full order (server-built). */
  whatsappUrl?: string;
}

const STEPS = [
  { key: "cart", label: "Cart", icon: ShoppingCart },
  { key: "address", label: "Address", icon: MapPin },
  { key: "delivery", label: "Delivery", icon: Truck },
  { key: "rx", label: "Prescription", icon: FileText },
  { key: "payment", label: "Payment", icon: CreditCard },
  { key: "review", label: "Review", icon: ClipboardCheck },
] as const;

export default function CheckoutPage() {
  const { cart, loading, refresh } = useCart();

  const [step, setStep] = useState(0);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");
  const [discountCode, setDiscountCode] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<
    "UPI_QR" | "UPI_ID" | "BANK_TRANSFER" | "WHATSAPP"
  >("UPI_ID");

  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [prescriptionId, setPrescriptionId] = useState<string | null>(null);
  const [rxUploading, setRxUploading] = useState(false);
  const [rxError, setRxError] = useState<string | null>(null);
  const [rxFileName, setRxFileName] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [order, setOrder] = useState<CreatedOrder | null>(null);

  const [utr, setUtr] = useState("");
  const [utrSubmitting, setUtrSubmitting] = useState(false);
  const [utrDone, setUtrDone] = useState(false);
  const [utrError, setUtrError] = useState<string | null>(null);

  const hasRx = (cart?.items ?? []).some((item) => item.rxRequired);
  const subtotalPaise = cart?.totals.sellableSubtotalPaise ?? 0;
  const items = cart?.items ?? [];

  const addressValid =
    fullName.trim().length >= 2 &&
    /^[0-9]{10}$/.test(phone.trim()) &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) &&
    line1.trim().length >= 4 &&
    city.trim().length >= 2 &&
    stateName.trim().length >= 2 &&
    /^[1-9][0-9]{5}$/.test(pincode.trim());

  // --- Serviceability quote (debounced) ---------------------------------
  useEffect(() => {
    if (!cart || cart.items.length === 0) return;
    if (!/^[1-9][0-9]{5}$/.test(pincode.trim())) {
      setQuote(null);
      setQuoteError(null);
      return;
    }
    setQuoteLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/shop/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pincode: pincode.trim(),
            subtotalPaise,
            discountCode: discountCode.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (res.ok && data.serviceable) {
          setQuote(data);
          setQuoteError(null);
        } else {
          setQuote(null);
          setQuoteError(data.error || "We do not deliver to this PIN code yet.");
        }
      } catch {
        setQuote(null);
        setQuoteError("Could not calculate delivery.");
      } finally {
        setQuoteLoading(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [cart, pincode, discountCode, subtotalPaise]);

  const handleRxUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setRxUploading(true);
    setRxError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/prescriptions", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setRxError(data.error || "Failed to upload prescription.");
      } else {
        setPrescriptionId(data.prescription?.id ?? data.id);
        setRxFileName(file.name);
      }
    } catch {
      setRxError("Failed to upload prescription.");
    } finally {
      setRxUploading(false);
    }
  };

  const handlePlaceOrder = async () => {
    setSubmitError(null);
    if (hasRx && !prescriptionId) {
      setSubmitError("Please upload your prescription before placing this order.");
      setStep(3);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: {
            fullName: fullName.trim(),
            phone: phone.trim(),
            email: email.trim(),
            line1: line1.trim(),
            line2: line2.trim() || undefined,
            city: city.trim(),
            state: stateName.trim(),
            pincode: pincode.trim(),
          },
          paymentMethod,
          discountCode: discountCode.trim() || undefined,
          prescriptionId: prescriptionId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || "Could not place order.");
      } else {
        setOrder(data.order);
        await refresh();
        // Hand the customer to WhatsApp with the full order pre-filled.
        // Short delay so the confirmation paints first; location.assign is
        // never popup-blocked, and the confirmation below stays as the
        // fallback if the navigation is interrupted.
        const whatsappUrl = (data.order as CreatedOrder | undefined)?.whatsappUrl;
        if (whatsappUrl) {
          window.setTimeout(() => {
            try {
              window.location.assign(whatsappUrl);
            } catch {
              /* fallback button remains on the confirmation screen */
            }
          }, 600);
        }
      }
    } catch {
      setSubmitError("Network error while placing order.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitUtr = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!order || !utr.trim()) return;
    setUtrSubmitting(true);
    setUtrError(null);
    try {
      const res = await fetch("/api/orders/payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, utr: utr.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUtrError(data.error || "Could not submit payment reference.");
      } else {
        setUtrDone(true);
      }
    } catch {
      setUtrError("Network error while submitting reference.");
    } finally {
      setUtrSubmitting(false);
    }
  };

  // --- Confirmation ------------------------------------------------------
  if (order) {
    return (
      <div className="max-w-2xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        <div className="bg-white rounded-3xl p-8 border border-black/5 shadow-sm space-y-6">
          <div className="flex items-center gap-3 text-[#104D38]">
            <CheckCircle2 className="w-8 h-8" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider">Order placed</p>
              <h1 className="text-2xl font-semibold text-[#242824]">
                Order #{order.orderNumber}
              </h1>
            </div>
          </div>

          <div className="rounded-2xl bg-[#F8F9F6] p-4 flex items-center justify-between">
            <span className="text-sm text-[#6F7770]">Total payable</span>
            <Price paise={order.totalPaise} className="text-2xl font-semibold text-[#104D38]" />
          </div>

          {order.whatsappUrl && (
            <a
              href={order.whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 w-full py-3.5 rounded-full bg-[#104D38] hover:bg-[#175840] text-white text-sm font-bold shadow-sm transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              Continue on WhatsApp — order details are pre-filled
            </a>
          )}
          <p className="text-xs text-[#6F7770] text-center -mt-3">
            We are opening WhatsApp for you with your full order, delivery address and
            payment details. Send the message to confirm your order with our team.
          </p>

          <div className="space-y-3 text-sm text-[#242824]">
            <h2 className="font-semibold text-[#104D38]">Manual payment instructions</h2>
            <p className="text-[#6F7770] text-xs leading-relaxed">
              Complete your transfer using the details below, then submit your UTR /
              transaction reference. Our team verifies the actual credit before your
              order is confirmed.
            </p>
            {order.paymentInstructions?.upiId && (
              <p>
                <span className="font-semibold">UPI ID:</span> {order.paymentInstructions.upiId}
              </p>
            )}
            {order.paymentInstructions?.bankDetails && (
              <p className="whitespace-pre-line">
                <span className="font-semibold">Bank transfer:</span>{" "}
                {order.paymentInstructions.bankDetails}
              </p>
            )}
            {order.paymentInstructions?.whatsappNumber && (
              <p>
                <span className="font-semibold">Assistance:</span>{" "}
                {order.paymentInstructions.whatsappNumber}
              </p>
            )}
            {!order.paymentInstructions?.upiId && !order.paymentInstructions?.bankDetails && (
              <p className="text-[#6F7770]">
                Payment details will be shared by our team — please contact support with
                your order number.
              </p>
            )}
          </div>

          {utrDone ? (
            <div className="rounded-2xl bg-[#E9F1E8] p-4 text-sm text-[#104D38] font-medium">
              Payment reference submitted for verification. Track progress in your account.
            </div>
          ) : (
            <form onSubmit={handleSubmitUtr} className="space-y-3 pt-2 border-t border-black/5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#6F7770]">
                Submit UTR / transaction reference
              </label>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  required
                  value={utr}
                  onChange={(event) => setUtr(event.target.value)}
                  placeholder="Enter UTR or transaction ID"
                  className="flex-1 rounded-full border border-black/10 px-4 py-2.5 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                />
                <ShopButton type="submit" disabled={utrSubmitting}>
                  {utrSubmitting ? "Submitting…" : "Submit reference"}
                </ShopButton>
              </div>
              {utrError && <p className="text-xs text-red-700">{utrError}</p>}
            </form>
          )}

          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              href="/account/orders"
              className="px-5 py-2.5 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840]"
            >
              View my orders
            </Link>
            <Link
              href="/shop"
              className="px-5 py-2.5 rounded-full bg-[#F8F9F6] text-[#242824] text-sm font-semibold hover:bg-[#E9F1E8]"
            >
              Continue shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!loading && (!cart || cart.items.length === 0)) {
    return (
      <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-14">
        <EmptyState
          title="Your cart is empty"
          description="Add meals or healthcare products before checking out."
          action={
            <Link
              href="/shop"
              className="inline-flex items-center px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840]"
            >
              Go to shop
            </Link>
          }
        />
      </div>
    );
  }

  const totals = quote?.totals;
  const canGoNext =
    step === 0
      ? items.length > 0
      : step === 1
      ? addressValid
      : step === 2
      ? Boolean(quote?.serviceable)
      : step === 3
      ? !hasRx || Boolean(prescriptionId)
      : step === 4
      ? true
      : true;

  let stepHint: string | null = null;
  if (step === 1 && !addressValid) stepHint = "Please complete all required address fields.";
  else if (step === 2 && quoteError) stepHint = quoteError;
  else if (step === 2 && !quote?.serviceable && !quoteError)
    stepHint = "Enter a serviceable PIN code to continue.";
  else if (step === 3 && hasRx && !prescriptionId)
    stepHint = "Upload your prescription to continue.";
  else if (step === 5 && submitError) stepHint = submitError;

  return (
    <div className="max-w-medvi mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      <SectionHeading
        eyebrow="Checkout"
        title="Delivery & payment"
        description="Six quick steps. Every total is calculated and verified on our server."
      />

      {/* Step indicator */}
      <ol
        aria-label="Checkout progress"
        className="flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar pb-1"
      >
        {STEPS.map((entry, index) => {
          const done = index < step;
          const active = index === step;
          const skipped = entry.key === "rx" && !hasRx;
          return (
            <li key={entry.key} className="shrink-0">
              <button
                type="button"
                onClick={() => index < step && setStep(index)}
                disabled={index > step}
                aria-current={active ? "step" : undefined}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-full text-xs font-bold transition-colors ${
                  active
                    ? "bg-[#104D38] text-white shadow-sm"
                    : done
                    ? "bg-[#E9F1E8] text-[#104D38]"
                    : "bg-white border border-black/5 text-[#6F7770]"
                } ${index > step ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
              >
                <span
                  className={`w-4 h-4 rounded-full text-[9px] flex items-center justify-center ${
                    active ? "bg-white text-[#104D38]" : done ? "bg-[#104D38] text-white" : "bg-black/5"
                  }`}
                >
                  {done ? "✓" : index + 1}
                </span>
                <span className="hidden sm:inline">{entry.label}</span>
                {skipped && <span className="hidden lg:inline text-[9px] font-medium opacity-70">(n/a)</span>}
              </button>
            </li>
          );
        })}
      </ol>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2">
          {/* ---------------------------------------------------- Step 1: Cart */}
          {step === 0 && (
            <div className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm space-y-4">
              <h2 className="text-lg font-semibold text-[#242824]">1. Review your cart</h2>
              <ul className="divide-y divide-black/5">
                {items.map((item) => (
                  <li
                    key={`${item.itemType}-${item.itemId}`}
                    className="py-3 flex items-center gap-3"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[#242824] truncate">
                        {item.name}
                      </p>
                      <p className="text-xs text-[#6F7770]">
                        {item.itemType === "MEAL" ? "Meal" : "Pharmacy"} · qty{" "}
                        {item.quantity}
                        {item.rxRequired && " · Rx item"}
                      </p>
                    </div>
                    <Price paise={item.lineTotalPaise} className="text-sm shrink-0" />
                  </li>
                ))}
              </ul>
              <div className="flex justify-between text-sm font-semibold text-[#242824] border-t border-black/5 pt-3">
                <span>Subtotal</span>
                <Price paise={subtotalPaise} />
              </div>
            </div>
          )}

          {/* ----------------------------------------------- Step 2: Address */}
          {step === 1 && (
            <div className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm space-y-4">
              <h2 className="text-lg font-semibold text-[#242824]">2. Contact & address</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  required
                  placeholder="Full name *"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  className="rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                />
                <input
                  required
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="Phone number *"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  className="rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                />
                <input
                  required
                  type="email"
                  placeholder="Email address *"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38] sm:col-span-2"
                />
                <input
                  required
                  placeholder="Address line 1 *"
                  value={line1}
                  onChange={(event) => setLine1(event.target.value)}
                  className="rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38] sm:col-span-2"
                />
                <input
                  placeholder="Address line 2 (optional)"
                  value={line2}
                  onChange={(event) => setLine2(event.target.value)}
                  className="rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38] sm:col-span-2"
                />
                <input
                  required
                  placeholder="City *"
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  className="rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                />
                <input
                  required
                  placeholder="State *"
                  value={stateName}
                  onChange={(event) => setStateName(event.target.value)}
                  className="rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                />
                <input
                  required
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="6-digit PIN code *"
                  value={pincode}
                  onChange={(event) => setPincode(event.target.value)}
                  className="rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                />
              </div>
            </div>
          )}

          {/* -------------------------------------- Step 3: Delivery/PIN/discount */}
          {step === 2 && (
            <div className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm space-y-5">
              <h2 className="text-lg font-semibold text-[#242824]">3. Serviceability</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                    Delivery PIN code
                  </label>
                  <input
                    inputMode="numeric"
                    maxLength={6}
                    value={pincode}
                    onChange={(event) => setPincode(event.target.value)}
                    placeholder="e.g. 110001"
                    className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-2">
                    Discount code (optional)
                  </label>
                  <input
                    value={discountCode}
                    onChange={(event) => setDiscountCode(event.target.value)}
                    placeholder="e.g. WELCOME10"
                    className="w-full rounded-2xl border border-black/10 px-4 py-3 text-sm bg-[#F8F9F6] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
                  />
                </div>
              </div>

              {quoteLoading && (
                <p className="text-sm text-[#6F7770]">Checking delivery…</p>
              )}
              {quoteError && (
                <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
                  {quoteError}
                </div>
              )}
              {quote?.serviceable && (
                <div className="rounded-2xl bg-[#E9F1E8] p-4 text-sm text-[#104D38] space-y-1">
                  <p className="font-semibold">
                    Delivery available to {pincode}
                    {quote.delivery?.area ? ` · ${quote.delivery.area}` : ""}
                    {quote.delivery?.etaDays
                      ? ` · ${quote.delivery.etaDays} day${quote.delivery.etaDays === 1 ? "" : "s"}`
                      : ""}
                  </p>
                  <p className="text-xs">
                    Fee: <Price paise={quote.delivery?.deliveryFeePaise ?? 0} className="text-xs" />
                    {quote.delivery?.minOrderPaise ? (
                      <>
                        {" "}
                        · Minimum order:{" "}
                        <Price paise={quote.delivery.minOrderPaise} className="text-xs" />
                      </>
                    ) : null}
                  </p>
                </div>
              )}
              {quote?.discount && !quote.discount.valid && discountCode.trim() && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  {quote.discount.reason ?? "This discount code is not valid."}
                </p>
              )}
            </div>
          )}

          {/* ------------------------------------------- Step 4: Prescription */}
          {step === 3 && (
            <div
              className={`bg-white rounded-3xl p-6 border shadow-sm space-y-4 ${
                hasRx ? "border-[#8F6412]/20" : "border-black/5"
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[#242824]">
                  4. Prescription
                </h2>
                {hasRx ? <Badge tone="amber">Required</Badge> : <Badge tone="gray">Not required</Badge>}
              </div>

              {hasRx ? (
                <>
                  <p className="text-xs text-[#6F7770]">
                    This order contains prescription-only items. Upload a clear photo or
                    PDF of a valid prescription. Our pharmacist reviews every prescription
                    manually — uploading never auto-approves your order.
                  </p>
                  <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#E9F1E8] text-[#104D38] text-sm font-semibold cursor-pointer hover:bg-[#104D38] hover:text-white transition-colors">
                    <Upload className="w-4 h-4" />
                    {rxUploading
                      ? "Uploading…"
                      : rxFileName
                      ? `Uploaded: ${rxFileName}`
                      : "Choose file"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={handleRxUpload}
                      className="hidden"
                    />
                  </label>
                  {prescriptionId && !rxError && (
                    <p className="text-xs text-[#104D38] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Prescription attached — awaiting
                      pharmacist review after payment.
                    </p>
                  )}
                  {rxError && <p className="text-xs text-red-700">{rxError}</p>}
                </>
              ) : (
                <p className="text-sm text-[#6F7770]">
                  No prescription items in this cart — nothing to upload.
                </p>
              )}
            </div>
          )}

          {/* ------------------------------------------- Step 5: Payment */}
          {step === 4 && (
            <div className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm space-y-4">
              <h2 className="text-lg font-semibold text-[#242824]">5. Payment method</h2>
              <p className="text-xs text-[#6F7770]">
                All payments are manual: you transfer first, submit your UTR, and our team
                verifies the credit before your order is confirmed.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { id: "UPI_ID", label: "UPI ID transfer" },
                  { id: "UPI_QR", label: "UPI QR code" },
                  { id: "BANK_TRANSFER", label: "Bank transfer (NEFT/IMPS)" },
                  { id: "WHATSAPP", label: "Assistance to pay" },
                ].map((method) => (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => setPaymentMethod(method.id as typeof paymentMethod)}
                    className={`p-4 rounded-2xl border text-left text-sm font-semibold transition-colors ${
                      paymentMethod === method.id
                        ? "border-[#104D38] bg-[#E9F1E8] text-[#104D38]"
                        : "border-black/10 bg-[#F8F9F6] text-[#242824] hover:border-[#104D38]/40"
                    }`}
                  >
                    {method.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ------------------------------------------- Step 6: Review */}
          {step === 5 && (
            <div className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm space-y-5">
              <h2 className="text-lg font-semibold text-[#242824]">6. Review & place order</h2>

              <div className="rounded-2xl bg-[#F8F9F6] p-4 text-sm space-y-2">
                <div className="flex justify-between gap-4">
                  <span className="text-[#6F7770]">Deliver to</span>
                  <span className="text-right font-medium text-[#242824]">
                    {fullName}, {line1}
                    {line2 ? `, ${line2}` : ""}, {city}, {stateName} — {pincode}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#6F7770]">Contact</span>
                  <span className="font-medium text-[#242824]">
                    {phone} · {email}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#6F7770]">Payment</span>
                  <span className="font-medium text-[#242824]">
                    {paymentMethod.replace(/_/g, " ")}
                  </span>
                </div>
                {hasRx && (
                  <div className="flex justify-between gap-4">
                    <span className="text-[#6F7770]">Prescription</span>
                    <span className="font-medium text-[#242824]">
                      {prescriptionId ? "Attached" : "Missing"}
                    </span>
                  </div>
                )}
              </div>

              <ul className="divide-y divide-black/5 text-sm">
                {items.map((item) => (
                  <li
                    key={`${item.itemType}-${item.itemId}`}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <span className="text-[#242824] truncate">
                      {item.name} × {item.quantity}
                    </span>
                    <Price paise={item.lineTotalPaise} className="shrink-0" />
                  </li>
                ))}
              </ul>

              {submitError && (
                <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
                  {submitError}
                </div>
              )}
            </div>
          )}
        </div>

        {/* --------------------------------------------------- Summary rail */}
        <div className="bg-white rounded-3xl p-6 border border-black/5 shadow-sm space-y-5 lg:sticky lg:top-24">
          <h2 className="text-lg font-semibold text-[#242824]">Order summary</h2>
          <div className="space-y-2 text-sm border-b border-black/5 pb-4">
            <div className="flex justify-between text-[#6F7770]">
              <span>Subtotal ({cart?.totals.itemCount ?? 0} items)</span>
              <Price paise={totals?.subtotalPaise ?? subtotalPaise} />
            </div>
            {totals && totals.discountPaise > 0 && (
              <div className="flex justify-between text-[#104D38]">
                <span>Discount{quote?.discount?.valid ? "" : ""}</span>
                <span>
                  -<Price paise={totals.discountPaise} />
                </span>
              </div>
            )}
            <div className="flex justify-between text-[#6F7770]">
              <span>Delivery</span>
              {totals ? (
                <Price paise={totals.deliveryFeePaise} />
              ) : (
                <span className="text-xs">{quoteLoading ? "Checking…" : "Enter PIN"}</span>
              )}
            </div>
          </div>

          <div className="flex justify-between items-center font-semibold text-[#242824]">
            <span>Total</span>
            <Price
              paise={totals?.totalPaise ?? subtotalPaise}
              className="text-xl text-[#104D38]"
            />
          </div>

          {stepHint && <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{stepHint}</p>}

          <div className="flex gap-2">
            {step > 0 && (
              <ShopButton
                variant="outline"
                onClick={() => setStep((current) => Math.max(0, current - 1))}
                disabled={submitting}
                className="flex-none"
              >
                <ChevronLeft className="w-4 h-4" /> Back
              </ShopButton>
            )}
            {step < STEPS.length - 1 ? (
              <ShopButton
                onClick={() => setStep((current) => Math.min(STEPS.length - 1, current + 1))}
                disabled={!canGoNext}
                className="flex-1"
              >
                Continue <ChevronRight className="w-4 h-4" />
              </ShopButton>
            ) : (
              <ShopButton
                onClick={handlePlaceOrder}
                disabled={submitting || (quote ? !quote.serviceable : true)}
                className="flex-1"
              >
                <ShieldCheck className="w-4 h-4" />
                {submitting ? "Placing order…" : "Place order"}
              </ShopButton>
            )}
          </div>

          <p className="text-[11px] text-[#6F7770] text-center leading-relaxed">
            Totals are re-verified on the server when you place the order.
          </p>
        </div>
      </div>
    </div>
  );
}
