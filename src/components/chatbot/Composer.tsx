"use client";

import React, { useEffect, useRef, useState } from "react";
import { LoaderCircle, RotateCcw, Send, Square } from "lucide-react";
import type { ChatErrorBanner } from "./useChatbot";

interface ComposerProps {
  sending: boolean;
  disabled: boolean;
  maxLength: number;
  disclaimer: string;
  error: ChatErrorBanner | null;
  onSubmit: (text: string) => void;
  onStop: () => void;
  onRetry: () => void;
}

export function Composer({
  sending,
  disabled,
  maxLength,
  disclaimer,
  error,
  onSubmit,
  onStop,
  onRetry,
}: ComposerProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [focused, setFocused] = useState(false);

  const remaining = maxLength - value.length;
  const canSend = value.trim().length > 0 && !sending && !disabled;

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 116)}px`;
  }, [value, textareaRef]);

  const submit = () => {
    if (!canSend) return;
    onSubmit(value);
    setValue("");
    requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (element) element.style.height = "auto";
    });
  };

  return (
    <div className="border-t border-black/[0.06] bg-white px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:pb-3">
      {error && (
        <div
          role="alert"
          className="mb-2.5 flex items-start justify-between gap-3 rounded-xl border border-[#EAD3CD] bg-[#FDF4F2] px-3 py-2"
        >
          <p className="text-[11.5px] leading-4 text-[#A85B4C]">{error.message}</p>
          {error.retryable && (
            <button
              type="button"
              onClick={onRetry}
              disabled={sending}
              className="flex shrink-0 items-center gap-1 rounded-full border border-[#E2BDB5] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#A85B4C] transition-colors hover:bg-[#FBEBE7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#A85B4C] disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              Retry
            </button>
          )}
        </div>
      )}

      <div
        className={`flex items-end gap-2 rounded-2xl border bg-[#F8F9F6] px-3 py-2 transition-colors duration-200 ${
          focused
            ? "border-[#2E936F]/50 bg-white ring-2 ring-[#2E936F]/15"
            : "border-black/[0.07]"
        }`}
      >
        <label htmlFor="chat-composer" className="sr-only">
          Type your message
        </label>
        <textarea
          id="chat-composer"
          ref={textareaRef}
          value={value}
          onChange={(event) => setValue(event.target.value.slice(0, maxLength))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              if (sending) return;
              submit();
            }
          }}
          rows={1}
          disabled={disabled}
          placeholder={disabled ? "The assistant is unavailable" : "Ask about our services…"}
          className="max-h-[116px] min-h-[24px] flex-1 resize-none bg-transparent py-1 text-[13.5px] leading-[21px] text-[#242824] placeholder:text-[#A7AEA8] focus:outline-none disabled:cursor-not-allowed disabled:text-[#9AA39C]"
          aria-describedby="chat-disclaimer"
        />

        {sending ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop generating"
            className="mb-[1px] flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#104D38] text-white transition-colors hover:bg-[#175840] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E936F]"
          >
            <Square className="h-3.5 w-3.5 fill-current" strokeWidth={0} />
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={!canSend}
            aria-label="Send message"
            className="mb-[1px] flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#104D38] text-white transition-all hover:bg-[#175840] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E936F] disabled:bg-[#C9D2CB] disabled:text-white/80"
          >
            <Send className="h-4 w-4" strokeWidth={1.75} />
          </button>
        )}
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-3">
        <p
          id="chat-disclaimer"
          className="text-[9.5px] leading-[14px] text-[#96A09A]"
        >
          {disclaimer}
        </p>
        <span
          className={`shrink-0 text-[9.5px] tabular-nums transition-opacity ${
            remaining <= 100 ? "opacity-100 text-[#A85B4C]" : "opacity-0"
          }`}
          aria-live="polite"
        >
          {remaining}
        </span>
      </div>
    </div>
  );
}
