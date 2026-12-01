"use client";

import React, { useEffect, useRef } from "react";
import { ArrowRight, UsersRound } from "lucide-react";
import { ChatWelcome } from "./ChatWelcome";
import { LeadCard } from "./LeadCard";
import { MessageBubble } from "./MessageBubble";
import type { UiMessage } from "./useChatbot";
import type { PublicChatbotConfig } from "@/lib/chatbot/types";

interface MessageListProps {
  config: PublicChatbotConfig;
  messages: UiMessage[];
  showSuggestions: boolean;
  lastSuggestions: string[];
  onSuggestion: (prompt: string) => void;
  onLead: () => void;
  onRetry: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function MessageList({
  config,
  messages,
  showSuggestions,
  lastSuggestions,
  onSuggestion,
  onLead,
  onRetry,
}: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !stickToBottomRef.current) return;
    element.scrollTo({
      top: element.scrollHeight,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, [messages, showSuggestions]);

  const handleScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
    stickToBottomRef.current = distance < 60;
  };

  const empty = messages.length === 0;
  const hasLeadCard = messages.some((message) => message.kind === "lead");

  const lastOffer = [...messages]
    .reverse()
    .find(
      (message) =>
        message.role === "assistant" &&
        message.kind === "text" &&
        message.status === "complete" &&
        message.offerLead
    );

  const showLeadButton =
    config.leadGeneration && lastOffer && !hasLeadCard && lastOffer === messages[messages.length - 1];

  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      className="chatbot-scroll flex-1 overflow-y-auto overscroll-contain px-4 py-5"
      role="log"
      aria-live="polite"
      aria-relevant="additions text"
      aria-label="Conversation"
    >
      {empty ? (
        <ChatWelcome config={config} onSuggestion={onSuggestion} onLead={onLead} />
      ) : (
        <div className="space-y-4">
          {messages.map((message) =>
            message.kind === "lead" ? (
              <div key={message.id} className="flex justify-start">
                <div className="w-full max-w-[92%]">
                  <LeadCard config={config} />
                </div>
              </div>
            ) : (
              <MessageBubble
                key={message.id}
                message={message}
                assistantName={config.assistantName}
                onRetry={onRetry}
              />
            )
          )}

          {showLeadButton && config.leadGeneration && (
            <div className="flex justify-start">
              <button
                type="button"
                onClick={onLead}
                className="group inline-flex items-center gap-1.5 rounded-full border border-[#104D38]/25 bg-[#E9F1E8] px-3.5 py-2 text-[12px] font-semibold text-[#104D38] transition-colors hover:bg-[#DCEBDD] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E936F]"
              >
                <UsersRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                Connect with the team
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                  strokeWidth={1.75}
                />
              </button>
            </div>
          )}

          {showSuggestions && !showLeadButton && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {lastSuggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => onSuggestion(suggestion)}
                  className="rounded-full border border-black/[0.08] bg-white px-3 py-1.5 text-[11.5px] font-medium text-[#1B6549] shadow-[0_1px_2px_rgba(16,33,17,0.04)] transition-all duration-200 hover:border-[#2E936F]/40 hover:bg-[#F4F8F4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E936F]"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
