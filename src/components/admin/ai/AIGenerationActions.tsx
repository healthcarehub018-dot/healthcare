"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, LoaderCircle, RefreshCw, ShieldOff } from "lucide-react";
import {
  retryAIGenerationAction,
  revokeAIEntitlementAction,
} from "@/actions/ai";

export function AIRetryButton({ generationId }: { generationId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const handleRetry = () => {
    setError(null);
    startTransition(async () => {
      const result = await retryAIGenerationAction(generationId);
      if (!result.success) {
        setError(result.error || "Retry failed.");
        return;
      }
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleRetry}
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-full border border-[#104D38]/20 px-3 py-1.5 text-[11px] font-semibold text-[#104D38] hover:bg-[#E9F1E8] disabled:opacity-50"
      >
        {pending ? (
          <LoaderCircle className="w-3 h-3 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="w-3 h-3" aria-hidden="true" />
        )}
        {pending ? "Retrying…" : "Retry"}
      </button>
      {error && (
        <span role="alert" className="flex items-center gap-1 text-[10px] text-[#8A2B2B] max-w-[180px] text-right">
          <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
          {error}
        </span>
      )}
    </div>
  );
}

export function AIRevokeButton({ entitlementId }: { entitlementId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRevoke = () => {
    setMessage(null);
    setError(null);
    startTransition(async () => {
      const result = await revokeAIEntitlementAction(entitlementId);
      if (!result.success) {
        setError(result.error || "Could not revoke access.");
        return;
      }
      setMessage(result.message || "Access revoked.");
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleRevoke}
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-full border border-black/10 px-3 py-1.5 text-[11px] font-semibold text-[#5C635C] hover:border-[#8A2B2B]/30 hover:text-[#8A2B2B] disabled:opacity-50"
      >
        {pending ? (
          <LoaderCircle className="w-3 h-3 animate-spin" aria-hidden="true" />
        ) : (
          <ShieldOff className="w-3 h-3" aria-hidden="true" />
        )}
        {pending ? "Revoking…" : "Revoke access"}
      </button>
      {message && (
        <span role="status" className="flex items-center gap-1 text-[10px] text-[#104D38] max-w-[180px] text-right">
          <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
          {message}
        </span>
      )}
      {error && (
        <span role="alert" className="text-[10px] text-[#8A2B2B] max-w-[180px] text-right">
          {error}
        </span>
      )}
    </div>
  );
}
