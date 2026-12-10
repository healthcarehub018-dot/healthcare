"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, RotateCcw, AlertTriangle } from "lucide-react";
import { Markdown } from "./Markdown";
import type { UiMessage } from "./useChatbot";

function formatTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function TypingIndicator({ name }: { name: string }) {
  return (
    <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-black/[0.06] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(16,33,17,0.04)]">
      <span className="sr-only">{name} is typing</span>
      {[0, 1, 2].map((index) => (
        <span
          key={index}
          aria-hidden="true"
          className="chatbot-typing-dot h-1.5 w-1.5 rounded-full bg-[#779D7C]"
          style={{ animationDelay: `${index * 160}ms` }}
        />
      ))}
    </div>
  );
}

interface MessageBubbleProps {
  message: UiMessage;
  assistantName: string;
  onRetry: () => void;
}

export function MessageBubble({ message, assistantName, onRetry }: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  if (message.status === "streaming" && !message.content) {
    return (
      <div className="flex justify-start">
        <TypingIndicator name={assistantName} />
      </div>
    );
  }

  const showMeta = !isUser;

  return (
    <div className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}>
      {!isUser && (
        <div className="mb-1 flex items-center gap-2 text-[10.5px] text-[#8B928C]">
          <span className="font-semibold text-[#6A716B]">{assistantName}</span>
          {message.mode === "demo" && (
            <span className="rounded-full bg-[#E9F1E8] px-1.5 py-[1px] text-[9px] font-semibold uppercase tracking-[0.1em] text-[#1B6549]">
              Demo answer
            </span>
          )}
        </div>
      )}

      <div
        className={[
          "max-w-[86%] px-3.5 py-2.5",
          isUser
            ? "rounded-2xl rounded-br-md bg-[#104D38] text-white shadow-[0_2px_8px_rgba(16,77,56,0.18)]"
            : "rounded-2xl rounded-bl-md border border-black/[0.06] bg-white shadow-[0_1px_3px_rgba(16,33,17,0.05)]",
        ].join(" ")}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap break-words text-[13.5px] leading-[21px] text-white">
            {message.content}
          </p>
        ) : (
          <div className="[&_p]:break-words">
            <Markdown content={message.content} />
          </div>
        )}

        {message.status === "streaming" && message.content && (
          <span
            aria-hidden="true"
            className="chatbot-caret ml-0.5 inline-block h-3 w-[2px] translate-y-[2px] bg-[#779D7C]"
          />
        )}
      </div>

      {!isUser && message.sources && message.sources.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {message.sources.map((source) => (
            <a
              key={source.id}
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex max-w-full items-center gap-1 rounded-full border border-black/[0.07] bg-white px-2.5 py-1 text-[10.5px] font-medium text-[#1B6549] transition-colors hover:border-[#2E936F]/40 hover:bg-[#F4F8F4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2E936F]"
            >
              <ExternalLink className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{source.title}</span>
            </a>
          ))}
        </div>
      )}

      {showMeta && (
        <div className="mt-1.5 flex items-center gap-2 px-1 text-[10px] text-[#9AA39C]">
          {message.status === "error" && (
            <span className="inline-flex items-center gap-1 font-medium text-[#A85B4C]">
              <AlertTriangle className="h-3 w-3" strokeWidth={1.75} />
              Interrupted
            </span>
          )}
          <span>{formatTime(message.createdAt)}</span>
          {message.status === "error" && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 font-semibold text-[#1B6549] underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2E936F]"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              Retry
            </button>
          )}
          {message.status === "complete" && message.content && (
            <button
              type="button"
              onClick={copy}
              className="inline-flex items-center gap-1 text-[#9AA39C] transition-colors hover:text-[#1B6549] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2E936F]"
              aria-label={copied ? "Copied" : "Copy response"}
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3" strokeWidth={2} />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" strokeWidth={1.75} />
                  <span>Copy</span>
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
