"use client";

import React from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

/**
 * Root-layout integration point for the chat widget.
 *
 * The widget itself is code-split (ssr: false) so no chatbot/AI code is part
 * of the initial page payload, and it never renders inside the admin area.
 */
const ChatbotWidget = dynamic(() => import("./ChatbotWidget"), {
  ssr: false,
  loading: () => null,
});

export function ChatbotMount() {
  const pathname = usePathname();

  if (pathname && pathname.startsWith("/admin")) return null;

  return <ChatbotWidget />;
}
