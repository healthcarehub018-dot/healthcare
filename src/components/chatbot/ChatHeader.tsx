"use client";

import React from "react";
import { Minus, RotateCcw, SquarePen } from "lucide-react";

interface ChatHeaderProps {
  assistantName: string;
  demoMode: boolean;
  onNewChat: () => void;
  onMinimize: () => void;
}

export function ChatHeader({
  assistantName,
  demoMode,
  onNewChat,
  onMinimize,
}: ChatHeaderProps) {
  return (
    <header className="flex items-center gap-3 bg-[#104D38] px-4 py-3.5">
      <div
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#779B7C] text-[15px] font-bold text-white"
      >
        S
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13.5px] font-semibold leading-tight tracking-[-0.01em] text-white">
            {assistantName}
          </span>
          {demoMode && (
            <span className="shrink-0 rounded-full border border-white/20 bg-white/10 px-2 py-[1px] text-[8.5px] font-semibold uppercase tracking-[0.12em] text-white/85">
              Demo
            </span>
          )}
        </div>
        <div className="mt-[3px] flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#8ED0A5]" aria-hidden="true" />
          <span className="truncate text-[11px] leading-none text-white/70">
            Here to help you
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onNewChat}
          title="Start a new conversation"
          aria-label="Start a new conversation"
          className="flex h-9 w-9 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#8ED0A5]"
        >
          <RotateCcw className="h-[17px] w-[17px]" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          onClick={onMinimize}
          title="Minimize chat"
          aria-label="Minimize chat"
          className="flex h-9 w-9 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#8ED0A5]"
        >
          <Minus className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>
      </div>
    </header>
  );
}
