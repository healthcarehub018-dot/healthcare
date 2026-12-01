"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChatApiError, fetchChatbotConfig, streamChat } from "./api";
import type {
  ChatTurn,
  PublicChatbotConfig,
  ReplyMode,
  RetrievedSource,
} from "@/lib/chatbot/types";

export type MessageKind = "text" | "lead";
export type MessageStatus = "complete" | "streaming" | "error";

export interface UiMessage {
  id: string;
  role: "user" | "assistant";
  kind: MessageKind;
  content: string;
  createdAt: number;
  mode?: ReplyMode;
  sources?: RetrievedSource[];
  suggestions?: string[];
  offerLead?: boolean;
  status: MessageStatus;
}

export interface ChatErrorBanner {
  code: string;
  message: string;
  retryable: boolean;
}

const STORAGE_KEY = "suzzmed.chat.v1";
const MAX_PERSISTED_MESSAGES = 40;
const HISTORY_TURNS = 12;

function uid(): string {
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function loadPersisted(): UiMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { v?: number; messages?: UiMessage[] };
    if (parsed?.v !== 1 || !Array.isArray(parsed.messages)) return [];
    return parsed.messages
      .filter((message) => message && typeof message.content === "string")
      .slice(-MAX_PERSISTED_MESSAGES);
  } catch {
    return [];
  }
}

function persist(messages: UiMessage[]): void {
  if (typeof window === "undefined") return;
  try {
    if (messages.length === 0) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ v: 1, messages: messages.slice(-MAX_PERSISTED_MESSAGES) })
    );
  } catch {
    /* storage may be unavailable (private mode / quota) */
  }
}

function toHistory(messages: UiMessage[]): ChatTurn[] {
  return messages
    .filter(
      (message) =>
        message.kind === "text" &&
        message.content.trim().length > 0 &&
        message.status !== "streaming"
    )
    .map((message) => ({ role: message.role, content: message.content }))
    .slice(-HISTORY_TURNS);
}

export interface ChatbotState {
  config: PublicChatbotConfig | null;
  configStatus: "idle" | "loading" | "ready" | "error";
  reloadConfig: () => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  messages: UiMessage[];
  sending: boolean;
  error: ChatErrorBanner | null;
  send: (text: string) => void;
  retry: () => void;
  stop: () => void;
  clear: () => void;
  addLeadCard: () => void;
  showSuggestions: boolean;
  lastSuggestions: string[];
}

export function useChatbot(): ChatbotState {
  const [config, setConfig] = useState<PublicChatbotConfig | null>(null);
  const [configStatus, setConfigStatus] = useState<"idle" | "loading" | "ready" | "error">(
    "idle"
  );
  const [configNonce, setConfigNonce] = useState(0);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<UiMessage[]>(() => loadPersisted());
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ChatErrorBanner | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const userStoppedRef = useRef(false);
  const configRef = useRef<PublicChatbotConfig | null>(null);
  configRef.current = config;

  /* ---- configuration (loaded once, lazily, from the public endpoint) ---- */
  useEffect(() => {
    let cancelled = false;
    setConfigStatus("loading");
    fetchChatbotConfig()
      .then((next) => {
        if (cancelled) return;
        setConfig(next);
        setConfigStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setConfigStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [configNonce]);

  /* ---- persistence (session only; skipped while a reply streams) ------- */
  useEffect(() => {
    const streaming = messages.some((message) => message.status === "streaming");
    if (!streaming) persist(messages);
  }, [messages]);

  const reloadConfig = useCallback(() => {
    setConfigNonce((nonce) => nonce + 1);
  }, []);

  const runStream = useCallback(
    async (history: ChatTurn[], assistantId: string) => {
      const controller = new AbortController();
      abortRef.current = controller;
      userStoppedRef.current = false;
      setSending(true);
      setError(null);

      try {
        const result = await streamChat({
          messages: history,
          signal: controller.signal,
          onDelta: (text) => {
            setMessages((current) =>
              current.map((message) =>
                message.id === assistantId
                  ? { ...message, content: message.content + text }
                  : message
              )
            );
          },
        });
        setMessages((current) =>
          current.map((message) =>
            message.id === assistantId
              ? {
                  ...message,
                  mode: result.mode,
                  sources: result.sources,
                  suggestions: result.suggestions,
                  offerLead: result.offerLead,
                  status: "complete",
                }
              : message
          )
        );
      } catch (caught) {
        const isAbort =
          (caught instanceof DOMException && caught.name === "AbortError") ||
          (caught instanceof Error && caught.name === "AbortError");

        if (isAbort && userStoppedRef.current) {
          // User pressed stop: keep whatever text already arrived.
          setMessages((current) =>
            current
              .map((message) =>
                message.id === assistantId && message.status === "streaming"
                  ? {
                      ...message,
                      status: (message.content
                        ? "complete"
                        : "error") as MessageStatus,
                    }
                  : message
              )
              .filter((message) => !(message.id === assistantId && !message.content))
          );
          setError(null);
        } else if (isAbort) {
          setMessages((current) =>
            current.filter((message) => !(message.id === assistantId && !message.content))
          );
        } else {
          const apiError =
            caught instanceof ChatApiError
              ? caught
              : new ChatApiError("unknown", "Something went wrong. Please try again.", 0);

          setMessages((current) => {
            let sawPartial = false;
            const next = current.map((message) => {
              if (message.id !== assistantId) return message;
              if (message.content) {
                sawPartial = true;
                return { ...message, status: "error" as MessageStatus };
              }
              return message;
            });
            return sawPartial ? next : next.filter((message) => message.id !== assistantId);
          });

          setError({
            code: apiError.code,
            message:
              apiError.code === "ai_unavailable"
                ? "The assistant is temporarily unavailable. Please try again shortly."
                : apiError.message,
            retryable: apiError.code !== "ai_unavailable",
          });
        }
      } finally {
        setSending(false);
        abortRef.current = null;
      }
    },
    []
  );

  const send = useCallback(
    (rawText: string) => {
      const text = rawText.trim();
      if (!text || sending) return;

      const active = configRef.current;
      const limit = active?.maxMessageLength ?? 1000;
      if (text.length > limit) {
        setError({
          code: "too_long",
          message: `Please keep messages under ${limit} characters.`,
          retryable: false,
        });
        return;
      }

      const now = Date.now();
      const userMessage: UiMessage = {
        id: uid(),
        role: "user",
        kind: "text",
        content: text,
        createdAt: now,
        status: "complete",
      };
      const assistantId = uid();
      const assistantMessage: UiMessage = {
        id: assistantId,
        role: "assistant",
        kind: "text",
        content: "",
        createdAt: now,
        status: "streaming",
      };

      const history = [...toHistory(messages), { role: "user" as const, content: text }];
      setError(null);
      setMessages((current) => [...current, userMessage, assistantMessage]);
      void runStream(history, assistantId);
    },
    [messages, runStream, sending]
  );

  const retry = useCallback(() => {
    if (sending) return;
    let lastUserIndex = -1;
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index].role === "user" && messages[index].kind === "text") {
        lastUserIndex = index;
        break;
      }
    }
    if (lastUserIndex < 0) {
      setError(null);
      return;
    }
    const text = messages[lastUserIndex].content;
    const remaining = messages.slice(0, lastUserIndex);
    setError(null);
    setMessages(remaining);
    // Re-send the preserved message with the remaining conversation as history.
    const now = Date.now();
    const userMessage: UiMessage = {
      id: uid(),
      role: "user",
      kind: "text",
      content: text,
      createdAt: now,
      status: "complete",
    };
    const assistantId = uid();
    const assistantMessage: UiMessage = {
      id: assistantId,
      role: "assistant",
      kind: "text",
      content: "",
      createdAt: now,
      status: "streaming",
    };
    const history = [...toHistory(remaining), { role: "user" as const, content: text }];
    setMessages([...remaining, userMessage, assistantMessage]);
    void runStream(history, assistantId);
  }, [messages, runStream, sending]);

  const stop = useCallback(() => {
    if (!abortRef.current) return;
    userStoppedRef.current = true;
    abortRef.current.abort();
  }, []);

  const clear = useCallback(() => {
    if (abortRef.current) {
      userStoppedRef.current = true;
      abortRef.current.abort();
    }
    setMessages([]);
    setError(null);
    persist([]);
  }, []);

  const addLeadCard = useCallback(() => {
    setMessages((current) => {
      const last = current[current.length - 1];
      if (last?.kind === "lead" && last.status !== "error") return current;
      return [
        ...current,
        {
          id: uid(),
          role: "assistant",
          kind: "lead",
          content: "",
          createdAt: Date.now(),
          status: "complete",
        },
      ];
    });
  }, []);

  // Suggestion chips for the most recent assistant answer.
  let lastSuggestions: string[] = [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role === "assistant" && message.kind === "text") {
      lastSuggestions = message.status === "complete" ? message.suggestions || [] : [];
      break;
    }
  }

  const showSuggestions =
    !sending && !error && lastSuggestions.length > 0 && Boolean(config?.enabled);

  return {
    config,
    configStatus,
    reloadConfig,
    open,
    setOpen,
    messages,
    sending,
    error,
    send,
    retry,
    stop,
    clear,
    addLeadCard,
    showSuggestions,
    lastSuggestions,
  };
}
