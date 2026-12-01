"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, AlertTriangle } from "lucide-react";
import { ChatHeader } from "./ChatHeader";
import { Composer } from "./Composer";
import { MessageList } from "./MessageList";
import type { ChatbotState } from "./useChatbot";

interface ChatWindowProps {
  open: boolean;
  chat: ChatbotState;
}

/**
 * Chat surface: desktop floating panel / mobile full-screen sheet.
 * The component stays mounted while closed so the conversation and the
 * draft message are preserved across open/close cycles.
 */
export function ChatWindow({ open, chat }: ChatWindowProps) {
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const config = chat.config;

  // Mobile keyboard handling: keep the composer above the on-screen keyboard
  // by tracking the visual viewport.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const update = () => {
      if (window.innerWidth >= 640) {
        setKeyboardOffset(0);
        return;
      }
      const offset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      setKeyboardOffset(offset > 60 ? offset : 0);
    };

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    window.addEventListener("orientationchange", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  const assistantName = config?.assistantName || "Suzzmed Assistant";

  return (
    <section
      id="suzzmed-chat-window"
      role="dialog"
      aria-label={`${assistantName} chat`}
      aria-hidden={!open}
      tabIndex={-1}
      /* Tells the site-wide Lenis smooth-scroll to leave this panel alone,
         so the conversation list scrolls natively instead of the page. */
      data-lenis-prevent=""
      className={`fixed bottom-0 left-0 right-0 top-0 z-[80] flex flex-col overflow-hidden border border-black/[0.06] bg-white shadow-[0_24px_60px_rgba(16,33,17,0.22)] transition-[opacity,transform,visibility] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:bottom-24 sm:left-auto sm:h-[min(640px,calc(100dvh-7rem))] sm:right-6 sm:top-auto sm:w-[404px] sm:rounded-[26px] ${
        open
          ? "visible translate-y-0 opacity-100 sm:scale-100"
          : "invisible pointer-events-none translate-y-3 opacity-0 sm:scale-[0.98]"
      }`}
      style={keyboardOffset > 0 ? { bottom: `${keyboardOffset}px` } : undefined}
    >
      {/* Mobile safe-area */}
      <div className="h-[env(safe-area-inset-top,0px)] shrink-0 bg-[#104D38] sm:hidden" />

      <ChatHeader
        assistantName={assistantName}
        demoMode={Boolean(config?.demoMode)}
        onNewChat={chat.clear}
        onMinimize={() => chat.setOpen(false)}
      />

      {chat.configStatus === "loading" && (
        <div className="flex flex-1 items-center justify-center bg-[#F8F9F6]">
          <span className="chatbot-typing-dot h-2 w-2 animate-pulse rounded-full bg-[#779D7C]" />
        </div>
      )}

      {chat.configStatus === "error" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-[#F8F9F6] px-6 text-center">
          <AlertTriangle className="h-5 w-5 text-[#A85B4C]" strokeWidth={1.75} />
          <p className="text-[13px] font-medium text-[#242824]">
            We couldn't load the assistant right now.
          </p>
          <button
            type="button"
            onClick={chat.reloadConfig}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#104D38] px-4 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-[#175840] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E936F]"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Try again
          </button>
        </div>
      )}

      {config && chat.configStatus === "ready" && (
        <>
          <div className="flex min-h-0 flex-1 flex-col bg-[#F8F9F6]">
            <MessageList
              config={config}
              messages={chat.messages}
              showSuggestions={chat.showSuggestions}
              lastSuggestions={chat.lastSuggestions}
              onSuggestion={chat.send}
              onLead={chat.addLeadCard}
              onRetry={chat.retry}
            />
          </div>

          <Composer
            sending={chat.sending}
            disabled={chat.configStatus !== "ready"}
            maxLength={config.maxMessageLength}
            disclaimer={config.disclaimer}
            error={chat.error}
            onSubmit={chat.send}
            onStop={chat.stop}
            onRetry={chat.retry}
          />
        </>
      )}
    </section>
  );
}
