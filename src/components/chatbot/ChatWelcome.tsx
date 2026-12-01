"use client";

import React from "react";
import { ArrowRight, ShieldCheck, Wrench } from "lucide-react";
import type { PublicChatbotConfig } from "@/lib/chatbot/types";

interface ChatWelcomeProps {
  config: PublicChatbotConfig;
  onSuggestion: (prompt: string) => void;
  onLead: () => void;
}

export function ChatWelcome({ config, onSuggestion, onLead }: ChatWelcomeProps) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center px-1 py-6 text-center">
      <div
        aria-hidden="true"
        className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#104D38] text-[19px] font-bold text-white shadow-[0_8px_20px_rgba(16,77,56,0.22)]"
      >
        S
      </div>

      <h2 className="text-[19px] font-semibold leading-tight tracking-[-0.02em] text-[#242824] text-balance">
        {config.greeting}
      </h2>
      <p className="mt-1.5 text-[13px] leading-relaxed text-[#6F7770]">
        {config.welcomeMessage}
      </p>

      {config.maintenanceMessage && (
        <div className="mt-4 flex w-full items-start gap-2 rounded-2xl border border-[#E6DFD4] bg-[#F5EDE6] px-3.5 py-3 text-left">
          <Wrench className="mt-[1px] h-4 w-4 shrink-0 text-[#A4855C]" strokeWidth={1.75} />
          <p className="text-[12px] leading-[18px] text-[#6B5C48]">
            {config.maintenanceMessage}
          </p>
        </div>
      )}

      {config.suggestions.length > 0 && (
        <div className="mt-5 w-full space-y-2">
          {config.suggestions.map((suggestion) => (
            <button
              key={suggestion.label}
              type="button"
              onClick={() => {
                if (suggestion.action === "lead" && config.leadGeneration) onLead();
                else onSuggestion(suggestion.prompt);
              }}
              className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-black/[0.07] bg-white px-4 py-3 text-left text-[13px] font-medium text-[#242824] shadow-[0_1px_2px_rgba(16,33,17,0.04)] transition-all duration-200 hover:border-[#2E936F]/40 hover:shadow-[0_6px_16px_rgba(16,77,56,0.09)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E936F]"
            >
              <span>{suggestion.label}</span>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-[#779D7C] transition-transform duration-200 group-hover:translate-x-0.5"
                strokeWidth={1.75}
              />
            </button>
          ))}
        </div>
      )}

      <div className="mt-6 w-full space-y-1.5 border-t border-black/[0.06] pt-4">
        <p className="flex items-start justify-center gap-1.5 text-[10.5px] leading-4 text-[#8B928C]">
          <ShieldCheck className="mt-[1px] h-3 w-3 shrink-0 text-[#779D7C]" strokeWidth={1.75} />
          <span className="text-left">{config.privacyNotice}</span>
        </p>
        {config.demoMode && (
          <p className="text-[10.5px] leading-4 text-[#8B928C]">
            Demo mode: answers are assembled from published website content, not an AI model.
          </p>
        )}
      </div>
    </div>
  );
}
