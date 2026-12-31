"use client";

import React, { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCopy,
  CreditCard,
  Loader2,
  Lock,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wallet,
} from "lucide-react";
import type { Question } from "@/lib/ai/schemas";
import type { PlanPreview } from "@/lib/ai/preview";
import type { PlanState } from "@/lib/ai/plans";
import { buildUpiUri } from "@/lib/shop/upi";
import { formatIndianMobileDisplay } from "@/lib/shop/validation";
import { GuidanceResultView, type GuidanceResultDto } from "./GuidanceResultView";
import { PlanPreviewCard } from "./PlanPreviewCard";

export interface CustomerGenerationDto {
  generationId: string;
  status: string;
  statusLabel: string;
  mode: string | null;
  locked: boolean;
  retryAvailable: boolean;
  result: (GuidanceResultDto & { disclaimer: string | null }) | null;
}

export interface GuidanceHistoryItem {
  id: string;
  generationId: string;
  version: number;
  kind: string;
  label: string;
  title: string;
  createdAt: string;
  isCurrent: boolean;
}

export interface PaymentInstructions {
  upiId?: string;
  bankDetails?: string;
  whatsappNumber?: string;
  supportPhone?: string;
}

type AnswerValue = string | boolean | string[];

const QUESTIONS_PER_STEP = 4;
const REVIEW_STEP = -1;
const FLOW = ["Goal", "Answer", "Preview", "Pay", "Unlock"];

function flowIndex(step: PlanState["step"]): number {
  switch (step) {
    case "BLOCKED":
      return 0;
    case "QUESTIONNAIRE":
      return 1;
    case "GENERATING":
    case "PREVIEW":
    case "REFERRED":
      return 2;
    case "PAYMENT":
    case "VERIFICATION":
      return 3;
    case "UNLOCKED":
      return 4;
    default:
      return 1;
  }
}

function isBlank(value: AnswerValue | undefined): boolean {
  return value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
}

function readInitialAnswers(
  questions: Question[],
  draft: Record<string, unknown>
): Record<string, AnswerValue> {
  const answers: Record<string, AnswerValue> = {};
  for (const q of questions) {
    const value = draft[q.id];
    if (value === undefined || value === null) continue;
    if (q.type === "boolean" && typeof value === "boolean") answers[q.id] = value;
    else if (q.type === "multi_choice" && Array.isArray(value)) {
      answers[q.id] = value.filter((v): v is string => typeof v === "string");
    } else if (typeof value === "string") answers[q.id] = value;
  }
  return answers;
}

/* ------------------------------------------------------------------ Step bar */

function StepBar({ step }: { step: PlanState["step"] }) {
  const active = flowIndex(step);
  return (
    <ol aria-label="Plan progress" className="flex items-center gap-1 sm:gap-2 overflow-x-auto pb-1">
      {FLOW.map((label, index) => {
        const done = index < active;
        const current = index === active;
        return (
          <li key={label} className="flex items-center gap-1 sm:gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider ${
                current
                  ? "bg-[#104D38] text-white"
                  : done
                    ? "bg-[#E9F1E8] text-[#104D38]"
                    : "bg-white text-[#8A908B] border border-black/5"
              }`}
            >
              {done ? <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> : index + 1}
              {label}
            </span>
            {index < FLOW.length - 1 && (
              <span className="h-px w-4 sm:w-7 bg-black/10" aria-hidden="true" />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/* --------------------------------------------------------------- Plan journey */

export function PlanJourney({
  planId,
  planTitle,
  deliverable,
  questionnaireTitle,
  questionnaireDescription,
  questions,
  consentText,
  draftAnswers,
  state,
  generation: initialGeneration,
  preview,
  paymentInstructions,
  history,
}: {
  planId: string;
  planTitle: string;
  deliverable: string;
  questionnaireTitle: string;
  questionnaireDescription: string;
  questions: Question[];
  consentText: string;
  draftAnswers: Record<string, unknown>;
  state: PlanState;
  generation: CustomerGenerationDto | null;
  preview: PlanPreview | null;
  paymentInstructions: PaymentInstructions | null;
  history: GuidanceHistoryItem[];
}) {
  const router = useRouter();
  const [, startRefresh] = useTransition();

  const steps = useMemo(() => {
    const chunks: Question[][] = [];
    for (let i = 0; i < questions.length; i += QUESTIONS_PER_STEP) {
      chunks.push(questions.slice(i, i + QUESTIONS_PER_STEP));
    }
    return chunks.length > 0 ? chunks : [[]];
  }, [questions]);

  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() =>
    readInitialAnswers(questions, draftAnswers)
  );
  const [consent, setConsent] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [utr, setUtr] = useState("");
  const [utrError, setUtrError] = useState<string | null>(null);
  const [utrSubmitting, setUtrSubmitting] = useState(false);
  const [utrDone, setUtrDone] = useState(false);
  const [proof, setProof] = useState<{ filename: string; mimeType: string; data: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [slowRetry, setSlowRetry] = useState(false);
  const draftDirty = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const generation = initialGeneration;
  const result = generation?.result ?? null;
  // A full result may only be rendered once the plan is unlocked (a safety
  // referral is not a deliverable, so it is always shown in full).
  const fullResult = result?.content ? result : null;
  const hasGeneration = Boolean(generation);
  const planStep = state.step;
  const unlocked = state.unlocked || planStep === "UNLOCKED";
  const showQuestionnaire = planStep === "QUESTIONNAIRE";

  /* ---------------------------------------------------------- draft saving */

  const saveDraft = React.useCallback(async () => {
    if (!draftDirty.current) return;
    draftDirty.current = false;
    try {
      await fetch(`/api/ai/entitlements/${planId}/answers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
    } catch {
      // Autosave is best-effort: the final submit re-validates everything.
    }
  }, [answers, planId]);

  function setAnswer(id: string, value: AnswerValue) {
    draftDirty.current = true;
    setAnswers((prev) => ({ ...prev, [id]: value }));
    setFieldErrors((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  function toggleMulti(id: string, option: string) {
    const current = Array.isArray(answers[id]) ? (answers[id] as string[]) : [];
    setAnswer(
      id,
      current.includes(option) ? current.filter((v) => v !== option) : [...current, option]
    );
  }

  /* -------------------------------------------------------------- polling */

  useEffect(() => {
    if (planStep !== "GENERATING") {
      setSlowRetry(false);
      return;
    }
    const poll = window.setInterval(() => startRefresh(() => router.refresh()), 4000);
    const slow = window.setTimeout(() => setSlowRetry(true), 45000);
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(slow);
    };
  }, [planStep, router, startRefresh]);

  useEffect(() => {
    if (planStep === "VERIFICATION") {
      const poll = window.setInterval(() => startRefresh(() => router.refresh()), 8000);
      return () => window.clearInterval(poll);
    }
  }, [planStep, router, startRefresh]);

  /* ------------------------------------------------------------- handlers */

  function validateStep(chunk: Question[]): boolean {
    const errors: Record<string, string> = {};
    for (const q of chunk) {
      if (q.required && isBlank(answers[q.id])) errors[q.id] = `${q.label} is required.`;
      if (q.type === "single_choice" && !isBlank(answers[q.id]) && !q.options?.includes(answers[q.id] as string)) {
        errors[q.id] = "Please choose one of the available options.";
      }
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function goNext() {
    setFormError(null);
    // Ignore clicks while a transition or submit is already in flight: a slow
    // draft save must not let a second click advance stepIndex twice.
    if (loading) return;
    // Question chunks: validate, save, advance.
    if (stepIndex >= 0 && stepIndex < steps.length - 1) {
      if (!validateStep(steps[stepIndex])) return;
      setLoading(true);
      try {
        await saveDraft();
        setStepIndex((i) => i + 1);
      } finally {
        setLoading(false);
      }
      return;
    }
    // Last question chunk -> open the review step (answers + consent).
    if (stepIndex >= 0) {
      if (!validateStep(steps[stepIndex])) return;
      setLoading(true);
      try {
        await saveDraft();
        setStepIndex(REVIEW_STEP);
      } finally {
        setLoading(false);
      }
      return;
    }
    // Review step -> final validation across every question, then submit.
    const errors: Record<string, string> = {};
    for (const q of questions) {
      if (q.required && isBlank(answers[q.id])) errors[q.id] = `${q.label} is required.`;
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please answer the remaining required questions before submitting.");
      const firstIndex = steps.findIndex((chunk) => chunk.some((q) => errors[q.id]));
      if (firstIndex >= 0) setStepIndex(firstIndex);
      return;
    }
    await handleSubmit();
  }

  function goBack() {
    setFormError(null);
    if (stepIndex === REVIEW_STEP) {
      setStepIndex(steps.length - 1);
      return;
    }
    if (stepIndex > 0) setStepIndex((i) => i - 1);
  }

  function jumpTo(questionId: string) {
    const index = steps.findIndex((chunk) => chunk.some((q) => q.id === questionId));
    if (index >= 0) {
      setStepIndex(index);
      setFieldErrors({});
      setFormError(null);
    }
  }

  async function handleSubmit() {
    setFormError(null);
    if (!consent) {
      setFormError("Please confirm your consent before submitting your answers.");
      return;
    }
    setLoading(true);
    setNotice(null);
    try {
      await saveDraft();
      const response = await fetch(`/api/ai/entitlements/${planId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers, consentGiven: consent }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.generation) {
        setFormError(data.error || "We could not prepare your plan. Please try again.");
        if (data.fieldErrors && typeof data.fieldErrors === "object") {
          setFieldErrors(data.fieldErrors as Record<string, string>);
        }
        return;
      }
      startRefresh(() => router.refresh());
    } catch {
      setFormError("A network issue interrupted the request. Your answers are saved — please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRetry() {
    if (!generation) return;
    setFormError(null);
    setLoading(true);
    try {
      const response = await fetch(`/api/ai/entitlements/${planId}/retry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ generationId: generation.generationId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.generation) {
        setFormError(data.error || "We could not retry right now. Your saved result is unchanged.");
        return;
      }
      startRefresh(() => router.refresh());
    } catch {
      setFormError("A network issue interrupted the retry. Your saved result is unchanged.");
    } finally {
      setLoading(false);
    }
  }

  async function handleUnlock() {
    setUnlocking(true);
    setFormError(null);
    try {
      const response = await fetch(`/api/ai/entitlements/${planId}/order`, { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setFormError(data.error || "We could not start checkout for this plan.");
        return;
      }
      if (data.unlocked) {
        setNotice("Your plan is unlocked.");
        startRefresh(() => router.refresh());
        return;
      }
      setNotice(
        data.orderNumber
          ? `Order ${data.orderNumber} created — complete the payment below.`
          : "Complete the payment below to unlock your plan."
      );
      startRefresh(() => router.refresh());
    } catch {
      setFormError("A network issue interrupted the request. Nothing was charged — please try again.");
    } finally {
      setUnlocking(false);
    }
  }

  async function handleProofChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      setProof(null);
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setUtrError("Payment proof must be 2 MB or smaller.");
      event.target.value = "";
      return;
    }
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(new Error("read failed"));
      reader.readAsDataURL(file);
    }).catch(() => null);
    if (!data) {
      setUtrError("Could not read that file. Please try another one.");
      return;
    }
    setProof({ filename: file.name.slice(0, 120), mimeType: file.type, data });
    setUtrError(null);
  }

  async function handlePay(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const orderId = state.order?.id;
    if (!orderId) return;
    const value = utr.trim().toUpperCase();
    if (!/^[\w-]{6,32}$/.test(value)) {
      setUtrError("Enter a valid UTR / reference number (6–32 characters).");
      return;
    }
    setUtrSubmitting(true);
    setUtrError(null);
    try {
      const response = await fetch("/api/orders/payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId,
          utr: value,
          ...(proof ? { proof } : {}),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setUtrError(data.error || "Could not submit your payment reference.");
        return;
      }
      setUtrDone(true);
      setNotice("Payment reference submitted. Our team verifies it against the bank credit before your plan unlocks.");
      startRefresh(() => router.refresh());
    } catch {
      setUtrError("A network issue interrupted the request. Please try again.");
    } finally {
      setUtrSubmitting(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setFormError(null);
    try {
      const response = await fetch(`/api/ai/entitlements/${planId}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setFormError(data.error || "Could not delete your plan data.");
        return;
      }
      setAnswers({});
      setConsent(false);
      setStepIndex(0);
      setConfirmDelete(false);
      startRefresh(() => router.refresh());
    } catch {
      setFormError("Could not delete your plan data. Please try again.");
    } finally {
      setDeleting(false);
    }
  }

  async function copyUpi() {
    const upiId = paymentInstructions?.upiId;
    if (!upiId) return;
    try {
      await navigator.clipboard.writeText(upiId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const inputClass =
    "w-full px-3.5 py-2.5 rounded-2xl border border-black/10 text-sm text-[#242824] focus:outline-none focus:ring-2 focus:ring-[#104D38] bg-white";

  const totalMissing = questions.filter((q) => q.required && isBlank(answers[q.id])).length;
  const isReview = stepIndex === REVIEW_STEP;
  const currentChunk = steps[Math.min(stepIndex, steps.length - 1)] ?? [];
  const progressPercent = isReview
    ? 100
    : Math.round(((stepIndex + 1) / (steps.length + 1)) * 100);

  /* ---------------------------------------------------------------- render */

  const header = (
    <div className="space-y-3">
      <StepBar step={planStep} />
      {notice && (
        <p
          role="status"
          className="rounded-2xl border border-[#104D38]/15 bg-[#E9F1E8] px-4 py-3 text-sm text-[#104D38] flex items-start gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{notice}</span>
        </p>
      )}
      {formError && (
        <p
          role="alert"
          className="rounded-2xl border border-[#8A2B2B]/15 bg-[#FDECEC] px-4 py-3 text-sm text-[#8A2B2B] flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{formError}</span>
        </p>
      )}
    </div>
  );

  /* Blocked / professional referral gate */
  if (planStep === "BLOCKED" && state.gateMessage) {
    return (
      <div className="space-y-6">
        {header}
        <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-6 sm:p-8 space-y-3">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#FBF3DD] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#7A5E12]">
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
            Professional involvement required
          </span>
          <p className="text-sm text-[#3F463F] leading-relaxed">{state.gateMessage}</p>
          <p className="text-xs text-[#6A716B]">Nothing has been charged for this plan.</p>
        </div>
      </div>
    );
  }

  /* Generating */
  if (planStep === "GENERATING") {
    return (
      <div className="space-y-6">
        {header}
        <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-8 text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-[#104D38]" aria-hidden="true" />
          <p className="font-semibold text-[#242824]">Preparing your plan…</p>
          <p className="text-sm text-[#6A716B] max-w-md mx-auto">
            Your answers are being turned into a structured plan. This page updates on its own —
            please keep it open.
          </p>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => startRefresh(() => router.refresh())}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#104D38]/20 px-4 py-2 text-xs font-semibold text-[#104D38] hover:bg-[#E9F1E8]"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Refresh status
            </button>
            {slowRetry && generation && (
              <button
                type="button"
                onClick={handleRetry}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#104D38] px-4 py-2 text-xs font-semibold text-white hover:bg-[#175840] disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                Taking too long? Try again
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* Locked preview + payment CTA */
  if ((planStep === "PREVIEW" || planStep === "PAYMENT") && preview && !unlocked) {
    const upiId = paymentInstructions?.upiId;
    const showPaymentForm = Boolean(state.order) && !utrDone;
    const upiUri =
      upiId && state.order
        ? buildUpiUri({ upiId, amountPaise: state.order.totalPaise, orderNumber: state.order.orderNumber })
        : null;

    return (
      <div className="space-y-6">
        {header}
        <PlanPreviewCard
          preview={preview}
          planTitle={planTitle}
          deliverable={deliverable}
          priceLabel={state.priceLabel}
          requiresPayment={state.requiresPayment}
          note={
            <span className="flex items-start gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                The complete plan stays on our servers until your payment is verified. Verified
                payments unlock it automatically — nothing has been charged yet.
              </span>
            </span>
          }
          cta={
            <div className="space-y-3 pt-1">
              <button
                type="button"
                onClick={handleUnlock}
                disabled={unlocking}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#104D38] px-6 py-3.5 text-sm font-semibold text-white hover:bg-[#175840] disabled:opacity-60"
              >
                {unlocking ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : state.requiresPayment ? (
                  <CreditCard className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                )}
                {unlocking
                  ? "Working…"
                  : state.requiresPayment
                    ? `Unlock for ${state.priceLabel}`
                    : "Unlock my plan"}
              </button>
              {!state.requiresPayment && (
                <p className="text-[11px] text-[#6A716B] text-center">
                  This goal is included — unlocking needs no payment.
                </p>
              )}
            </div>
          }
        />

        {showPaymentForm && state.order && (
          <section className="bg-white rounded-3xl border border-black/5 shadow-sm p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-[#104D38]" aria-hidden="true" />
              <h2 className="text-lg font-bold text-[#242824]">Complete your payment</h2>
            </div>

            <div className="rounded-2xl bg-[#F8F9F6] border border-black/5 p-4 space-y-1.5 text-sm text-[#3F463F]">
              <p>
                Order <span className="font-semibold text-[#242824]">{state.order.orderNumber}</span>{" "}
                · Amount{" "}
                <span className="font-semibold text-[#242824]">
                  ₹{(state.order.totalPaise / 100).toLocaleString("en-IN")}
                </span>
              </p>
              {upiId && (
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#242824]">UPI ID:</span>
                  <code className="text-[#104D38] font-semibold">{upiId}</code>
                  <button
                    type="button"
                    onClick={copyUpi}
                    className="inline-flex items-center gap-1 rounded-full border border-black/10 px-2.5 py-1 text-[11px] font-semibold text-[#5C635C] hover:bg-white"
                  >
                    <ClipboardCopy className="w-3 h-3" aria-hidden="true" />
                    {copied ? "Copied" : "Copy"}
                  </button>
                </p>
              )}
              {paymentInstructions?.bankDetails && (
                <p className="whitespace-pre-line text-xs text-[#5C635C]">
                  <span className="font-semibold text-[#242824]">Bank transfer:</span>{" "}
                  {paymentInstructions.bankDetails}
                </p>
              )}
              {paymentInstructions?.whatsappNumber && (
                <p className="text-xs text-[#5C635C]">
                  <span className="font-semibold text-[#242824]">Payment help:</span>{" "}
                  {formatIndianMobileDisplay(paymentInstructions.whatsappNumber)}
                </p>
              )}
            </div>

            {state.order.rejectionReason && (
              <p
                role="alert"
                className="rounded-2xl border border-[#8A2B2B]/15 bg-[#FDECEC] px-4 py-3 text-sm text-[#8A2B2B] leading-relaxed"
              >
                Your last payment reference was declined: {state.order.rejectionReason}. Please
                send the payment again and submit a new reference below — nothing has been
                unlocked yet.
              </p>
            )}

            {upiUri && (
              <a
                href={upiUri}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-[#104D38]/20 px-5 py-2.5 text-sm font-semibold text-[#104D38] hover:bg-[#E9F1E8]"
              >
                <Wallet className="w-4 h-4" aria-hidden="true" />
                Pay with a UPI app
              </a>
            )}

            <form onSubmit={handlePay} className="space-y-3" noValidate>
              <label htmlFor="plan-utr" className="block text-sm font-semibold text-[#242824]">
                UTR / transaction reference
              </label>
              <input
                id="plan-utr"
                type="text"
                value={utr}
                onChange={(e) => setUtr(e.target.value)}
                placeholder="Enter UTR or transaction ID"
                maxLength={32}
                autoComplete="off"
                className={inputClass}
                aria-describedby={utrError ? "plan-utr-error" : "plan-utr-help"}
              />
              <p id="plan-utr-help" className="text-xs text-[#6A716B] leading-relaxed">
                Send the payment first, then paste the reference here. A screenshot alone is never
                treated as verified — our team checks the actual credit before your plan unlocks.
              </p>
              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleProofChange}
                  className="block w-full text-xs text-[#5C635C] file:mr-3 file:rounded-full file:border-0 file:bg-[#F8F9F6] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-[#242824]"
                  aria-label="Optional payment proof"
                />
                {proof && (
                  <p className="text-[11px] text-[#6A716B] mt-1">Attached: {proof.filename}</p>
                )}
              </div>
              {utrError && (
                <p id="plan-utr-error" role="alert" className="text-xs text-[#8A2B2B]">
                  {utrError}
                </p>
              )}
              <button
                type="submit"
                disabled={utrSubmitting}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#104D38] px-6 py-3 text-sm font-semibold text-white hover:bg-[#175840] disabled:opacity-60"
              >
                {utrSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="w-4 h-4" aria-hidden="true" />
                )}
                {utrSubmitting ? "Submitting…" : "Submit payment reference"}
              </button>
            </form>
          </section>
        )}

        {hasGeneration && generation?.retryAvailable && (
          <div className="rounded-2xl border border-[#8A6D1A]/20 bg-[#FBF3DD] px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
            <p className="text-sm text-[#6B5414] flex items-start gap-2 flex-1">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                AI generation was temporarily unavailable, so a General Guidance plan was
                prepared instead. You can retry without another payment.
              </span>
            </p>
            <button
              type="button"
              onClick={handleRetry}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#104D38] px-4 py-2 text-xs font-semibold text-white hover:bg-[#175840] disabled:opacity-60 shrink-0"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {loading ? "Retrying…" : "Retry AI generation"}
            </button>
          </div>
        )}
      </div>
    );
  }

  /* Payment submitted, waiting for verification */
  if (planStep === "VERIFICATION" && state.order) {
    return (
      <div className="space-y-6">
        {header}
        <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-6 sm:p-8 space-y-4 text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#FBF3DD] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#7A5E12] mx-auto">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Payment under verification
          </span>
          <h2 className="text-lg font-bold text-[#242824]">
            We received reference {state.order.utr ?? ""}
          </h2>
          <p className="text-sm text-[#5C635C] max-w-lg mx-auto leading-relaxed">
            Order {state.order.orderNumber} for ₹
            {(state.order.totalPaise / 100).toLocaleString("en-IN")} is being verified against the
            bank credit. Your plan unlocks automatically as soon as the payment is verified —
            no further action is needed.
          </p>
          {state.order.rejectionReason && (
            <p className="text-sm text-[#8A2B2B] max-w-lg mx-auto">
              Last submission was declined: {state.order.rejectionReason}. Please submit a new
              reference below.
            </p>
          )}
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => startRefresh(() => router.refresh())}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#104D38]/20 px-4 py-2 text-xs font-semibold text-[#104D38] hover:bg-[#E9F1E8]"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Check status
            </button>
          </div>
          <p className="text-[11px] text-[#6A716B]">
            Need help? Contact the Suzzmed care team with order {state.order.orderNumber}.
          </p>
        </div>
      </div>
    );
  }

  /* Full plan / referral result */
  if ((unlocked || planStep === "REFERRED") && result) {
    return (
      <div className="space-y-6">
        {header}
        {planStep === "REFERRED" && !unlocked && (
          <div className="rounded-2xl border border-[#8A6D1A]/20 bg-[#FBF3DD] px-4 py-3 flex items-start gap-2 text-sm text-[#6B5414]">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              This request needs a qualified professional rather than an automated plan, so no
              payment is required. Please contact a qualified healthcare professional to discuss
              your situation — the care team can help you reach one.
            </span>
          </div>
        )}
        {unlocked && (
          <div className="rounded-2xl bg-[#E9F1E8] border border-[#104D38]/10 px-4 py-3 flex items-center gap-2 text-sm text-[#104D38] font-semibold">
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            Unlocked — this plan is yours to revisit any time from My Plans.
          </div>
        )}
        <div className={loading ? "opacity-60 pointer-events-none transition-opacity" : ""}>
          {fullResult ? (
            <GuidanceResultView result={fullResult} />
          ) : (
            <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-6 text-sm text-[#5C635C]">
              Your saved plan is being reloaded. Please refresh to continue.
            </div>
          )}
        </div>
        <PlanActions
          generation={generation}
          history={history}
          loading={loading}
          confirmDelete={confirmDelete}
          deleting={deleting}
          onRetry={handleRetry}
          onConfirmDelete={() => setConfirmDelete(true)}
          onCancelDelete={() => setConfirmDelete(false)}
          onDelete={handleDelete}
        />
      </div>
    );
  }

  /* Unlocked but the saved result is missing (e.g. a failed generation on an
     already-paid plan): offer the retry instead of a dead end. */
  if (planStep === "UNLOCKED" && !fullResult) {
    return (
      <div className="space-y-6">
        {header}
        <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-6 sm:p-8 space-y-3 text-center">
          <AlertTriangle className="w-7 h-7 mx-auto text-[#7A5E12]" aria-hidden="true" />
          <p className="font-semibold text-[#242824]">Your plan could not be prepared yet</p>
          <p className="text-sm text-[#6A716B] max-w-md mx-auto leading-relaxed">
            Your payment is confirmed and nothing will be charged again, but the plan content is
            unavailable right now. Retry to generate it, or contact the Suzzmed care team.
          </p>
          <button
            type="button"
            onClick={handleRetry}
            disabled={loading || !generation?.retryAvailable}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#104D38] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#175840] disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
            )}
            {loading ? "Retrying…" : "Retry generation"}
          </button>
        </div>
        <PlanActions
          generation={generation}
          history={history}
          loading={loading}
          confirmDelete={confirmDelete}
          deleting={deleting}
          onRetry={handleRetry}
          onConfirmDelete={() => setConfirmDelete(true)}
          onCancelDelete={() => setConfirmDelete(false)}
          onDelete={handleDelete}
        />
      </div>
    );
  }

  /* Questionnaire (multi-step, with review) */
  if (showQuestionnaire) {
    return (
      <div className="space-y-6">
        {header}

        {!hasGeneration && (
          <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-6 sm:p-8 space-y-2">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="text-lg font-bold text-[#242824]">{questionnaireTitle}</h2>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#104D38]">
                {isReview ? "Review" : `Step ${stepIndex + 1} of ${steps.length + 1}`}
              </span>
            </div>
            {questionnaireDescription && (
              <p className="text-sm text-[#6A716B] leading-relaxed">{questionnaireDescription}</p>
            )}
            <div
              className="h-1.5 w-full rounded-full bg-[#E9EDE9] overflow-hidden"
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Questionnaire progress"
            >
              <div
                className="h-full rounded-full bg-[#104D38] transition-all"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            {totalMissing > 0 && (
              <p className="text-[11px] text-[#6A716B]">
                {totalMissing} required question{totalMissing === 1 ? "" : "s"} remaining
              </p>
            )}
          </div>
        )}

        {generation && !generation.result && generation.retryAvailable && (
          <div className="rounded-2xl border border-[#8A6D1A]/20 bg-[#FBF3DD] px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
            <p className="text-sm text-[#6B5414] flex items-start gap-2 flex-1">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                We could not finish preparing your plan. Your answers are saved — try again, or
                adjust them below.
              </span>
            </p>
            <button
              type="button"
              onClick={handleRetry}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#104D38] px-4 py-2 text-xs font-semibold text-white hover:bg-[#175840] disabled:opacity-60 shrink-0"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {loading ? "Retrying…" : "Try again"}
            </button>
          </div>
        )}

        <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-6 sm:p-8 space-y-6">
          {isReview ? (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#242824] uppercase tracking-wide">
                  Review your answers
                </h3>
                <p className="text-xs text-[#6A716B] mt-1">
                  Check everything before we prepare your plan.
                </p>
              </div>
              <dl className="divide-y divide-black/5">
                {questions.map((q) => {
                  const value = answers[q.id];
                  const display = Array.isArray(value)
                    ? value.join(", ")
                    : typeof value === "boolean"
                      ? value
                        ? "Yes"
                        : "No"
                      : typeof value === "string" && value.trim()
                        ? value
                        : "—";
                  return (
                    <div key={q.id} className="py-3 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <dt className="text-xs font-semibold text-[#6A716B]">{q.label}</dt>
                        <dd className="text-sm text-[#242824] break-words">{display}</dd>
                      </div>
                      <button
                        type="button"
                        onClick={() => jumpTo(q.id)}
                        className="text-xs font-semibold text-[#104D38] hover:underline shrink-0"
                      >
                        Edit
                      </button>
                    </div>
                  );
                })}
              </dl>

              <label className="flex items-start gap-3 rounded-2xl bg-[#F8F9F6] border border-black/5 p-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#104D38]"
                />
                <span className="text-xs text-[#3F463F] leading-relaxed">{consentText}</span>
              </label>
            </div>
          ) : (
            <div className="space-y-6">
              {currentChunk.map((q) => {
                const answer = answers[q.id];
                const error = fieldErrors[q.id];
                const describedBy = error
                  ? `${q.id}-error`
                  : q.helpText
                    ? `${q.id}-help`
                    : undefined;
                return (
                  <fieldset key={q.id} className="space-y-2">
                    <legend className="text-sm font-semibold text-[#242824]">
                      {q.label}
                      {q.required ? (
                        <span className="text-[#8A2B2B] ml-1" aria-hidden="true">
                          *
                        </span>
                      ) : (
                        <span className="ml-1.5 text-[11px] font-normal text-[#6A716B]">
                          optional
                        </span>
                      )}
                    </legend>
                    {q.helpText && (
                      <p id={`${q.id}-help`} className="text-xs text-[#6A716B] leading-relaxed">
                        {q.helpText}
                      </p>
                    )}

                    {q.type === "single_choice" && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(q.options ?? []).map((option) => {
                          const selected = answer === option;
                          return (
                            <label
                              key={option}
                              className={`flex cursor-pointer items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 text-sm transition-colors ${
                                selected
                                  ? "border-[#104D38] bg-[#E9F1E8] text-[#104D38]"
                                  : "border-black/10 hover:border-[#104D38]/40 text-[#3F463F]"
                              }`}
                            >
                              <input
                                type="radio"
                                name={q.id}
                                value={option}
                                checked={selected}
                                onChange={() => setAnswer(q.id, option)}
                                className="mt-0.5 accent-[#104D38]"
                                aria-describedby={describedBy}
                              />
                              <span>{option}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {q.type === "multi_choice" && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(q.options ?? []).map((option) => {
                          const selected = Array.isArray(answer) && answer.includes(option);
                          return (
                            <label
                              key={option}
                              className={`flex cursor-pointer items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 text-sm transition-colors ${
                                selected
                                  ? "border-[#104D38] bg-[#E9F1E8] text-[#104D38]"
                                  : "border-black/10 hover:border-[#104D38]/40 text-[#3F463F]"
                              }`}
                            >
                              <input
                                type="checkbox"
                                name={q.id}
                                value={option}
                                checked={selected}
                                onChange={() => toggleMulti(q.id, option)}
                                className="mt-0.5 accent-[#104D38]"
                                aria-describedby={describedBy}
                              />
                              <span>{option}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {q.type === "boolean" && (
                      <div className="flex gap-3">
                        {[
                          { label: "Yes", value: true },
                          { label: "No", value: false },
                        ].map((opt) => (
                          <label
                            key={opt.label}
                            className={`flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm ${
                              answer === opt.value
                                ? "border-[#104D38] bg-[#E9F1E8] text-[#104D38]"
                                : "border-black/10 text-[#3F463F]"
                            }`}
                          >
                            <input
                              type="radio"
                              name={q.id}
                              checked={answer === opt.value}
                              onChange={() => setAnswer(q.id, opt.value)}
                              className="accent-[#104D38]"
                              aria-describedby={describedBy}
                            />
                            {opt.label}
                          </label>
                        ))}
                      </div>
                    )}

                    {q.type === "short_text" && (
                      <input
                        type="text"
                        name={q.id}
                        value={typeof answer === "string" ? answer : ""}
                        onChange={(e) => setAnswer(q.id, e.target.value)}
                        maxLength={q.maxLength ?? 160}
                        placeholder={q.placeholder}
                        className={inputClass}
                        aria-describedby={describedBy}
                      />
                    )}

                    {q.type === "long_text" && (
                      <textarea
                        name={q.id}
                        value={typeof answer === "string" ? answer : ""}
                        onChange={(e) => setAnswer(q.id, e.target.value)}
                        maxLength={q.maxLength ?? 600}
                        rows={3}
                        placeholder={q.placeholder}
                        className={inputClass}
                        aria-describedby={describedBy}
                      />
                    )}

                    {error && (
                      <p id={`${q.id}-error`} role="alert" className="text-xs text-[#8A2B2B]">
                        {error}
                      </p>
                    )}
                  </fieldset>
                );
              })}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
            <button
              type="button"
              onClick={goBack}
              disabled={loading || (stepIndex === 0 && !isReview)}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-black/10 px-5 py-3 text-sm font-semibold text-[#5C635C] hover:bg-[#F8F9F6] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back
            </button>
            <button
              type="button"
              onClick={goNext}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#104D38] px-6 py-3 text-sm font-semibold text-white hover:bg-[#175840] disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : isReview ? (
                <Send className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              )}
              {loading
                ? "Preparing your plan…"
                : isReview
                  ? "Submit and generate my plan"
                  : "Continue"}
            </button>
            <p className="text-[11px] text-[#6A716B] flex items-center gap-1.5 sm:ml-auto">
              <ShieldCheck className="w-3.5 h-3.5 text-[#104D38]" aria-hidden="true" />
              Progress saves automatically.
            </p>
          </div>
        </div>

        {history.length === 0 && (
          <p className="text-[11px] text-[#6A716B] text-center">
            Your answers are used only to prepare this plan and can be deleted at any time.
          </p>
        )}
      </div>
    );
  }

  /* Fallback: generation exists but no usable state yet */
  return (
    <div className="space-y-6">
      {header}
      <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-8 text-center space-y-3">
        <Loader2 className="w-7 h-7 animate-spin mx-auto text-[#104D38]" aria-hidden="true" />
        <p className="font-semibold text-[#242824]">Loading your plan…</p>
        <button
          type="button"
          onClick={() => startRefresh(() => router.refresh())}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#104D38]/20 px-4 py-2 text-xs font-semibold text-[#104D38] hover:bg-[#E9F1E8]"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Refresh
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ action row */

function PlanActions({
  generation,
  history,
  loading,
  confirmDelete,
  deleting,
  onRetry,
  onConfirmDelete,
  onCancelDelete,
  onDelete,
}: {
  generation: CustomerGenerationDto | null;
  history: GuidanceHistoryItem[];
  loading: boolean;
  confirmDelete: boolean;
  deleting: boolean;
  onRetry: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      {history.length > 0 && (
        <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-6 space-y-3">
          <h2 className="text-sm font-bold text-[#242824]">Saved result history</h2>
          <ul className="divide-y divide-black/5">
            {history.map((item) => (
              <li
                key={item.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
              >
                <div>
                  <p className="text-sm text-[#242824] font-medium">
                    {item.title}
                    {item.isCurrent && (
                      <span className="ml-2 text-[10px] font-bold uppercase tracking-wider text-[#104D38]">
                        Current
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-[#6A716B]" suppressHydrationWarning>
                    {item.label} · v{item.version} ·{" "}
                    {new Date(item.createdAt).toLocaleString()}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-[#6A716B]">
            Older results are preserved as versioned snapshots and never change silently when
            prompts or models are updated.
          </p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <button
          type="button"
          onClick={onRetry}
          disabled={loading || !generation?.retryAvailable}
          className="inline-flex items-center justify-center gap-2 rounded-full border border-[#104D38]/20 px-5 py-2.5 text-xs font-semibold text-[#104D38] hover:bg-[#E9F1E8] disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Retry generation
        </button>
        {!confirmDelete ? (
          <button
            type="button"
            onClick={onConfirmDelete}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-black/10 px-5 py-2.5 text-xs font-semibold text-[#5C635C] hover:bg-[#F8F9F6]"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Delete my plan data
          </button>
        ) : (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-[#5C635C]">
              Delete your answers and results for this plan? Your order stays intact.
            </span>
            <button
              type="button"
              onClick={onDelete}
              disabled={deleting}
              className="rounded-full bg-[#8A2B2B] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
            >
              {deleting ? "Deleting…" : "Confirm delete"}
            </button>
            <button
              type="button"
              onClick={onCancelDelete}
              className="rounded-full border border-black/10 px-4 py-2 text-xs font-semibold text-[#5C635C]"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </>
  );
}
