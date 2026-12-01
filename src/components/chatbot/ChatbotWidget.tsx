"use client";

import React, { useEffect, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import { ChatWindow } from "./ChatWindow";
import { useChatbot } from "./useChatbot";

/**
 * Floating launcher + chat window.
 * Renders nothing while settings load or when the chatbot is disabled, so a
 * disabled assistant never leaves stray UI on the page.
 */
export default function ChatbotWidget() {
  const chat = useChatbot();
  const { open, setOpen } = chat;
  const [launcherReady, setLauncherReady] = useState(false);
  const config = chat.config;

  const enabled =
    chat.configStatus === "error" ||
    (chat.configStatus === "ready" && config?.enabled !== false);

  useEffect(() => {
    if (!enabled || chat.configStatus === "loading") return;
    const timer = setTimeout(() => setLauncherReady(true), 60);
    return () => clearTimeout(timer);
  }, [enabled, chat.configStatus]);

  // Close on Escape while the window is open.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  // Move focus into the dialog when it opens (accessibility).
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      const input = document.getElementById("chat-composer");
      const dialog = document.getElementById("suzzmed-chat-window");
      if (input instanceof HTMLElement) input.focus({ preventScroll: true });
      else if (dialog instanceof HTMLElement) dialog.focus({ preventScroll: true });
    }, 220);
    return () => clearTimeout(timer);
  }, [open]);

  if (!enabled || chat.configStatus === "loading") return null;

  return (
    <>
      <ChatWindow open={open} chat={chat} />

      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={open ? "Close chat assistant" : "Open chat assistant"}
        aria-expanded={open}
        aria-controls="suzzmed-chat-window"
        className={`group fixed bottom-[max(16px,env(safe-area-inset-bottom))] right-4 z-[90] flex items-center gap-3 sm:bottom-6 sm:right-6 ${
          launcherReady ? "chatbot-launcher" : "opacity-0"
        }`}
      >
        <span className="pointer-events-none hidden translate-x-1 rounded-full border border-black/[0.06] bg-white px-3 py-1.5 text-[12px] font-medium text-[#242824] opacity-0 shadow-[0_6px_18px_rgba(16,33,17,0.12)] transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100 sm:inline-block">
          Need help?
        </span>

        <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-[#104D38] text-white shadow-[0_12px_30px_rgba(16,77,56,0.35)] transition-all duration-300 group-hover:-translate-y-0.5 group-hover:bg-[#175840] group-hover:shadow-[0_16px_34px_rgba(16,77,56,0.4)] group-active:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E936F]">
          {open ? (
            <X className="h-6 w-6" strokeWidth={1.75} />
          ) : (
            <MessageCircle className="h-6 w-6" strokeWidth={1.75} />
          )}
          {!open && (
            <span
              aria-hidden="true"
              className="absolute right-0 top-0 h-3 w-3 rounded-full border-2 border-white bg-[#8ED0A5]"
            />
          )}
        </span>
      </button>
    </>
  );
}
