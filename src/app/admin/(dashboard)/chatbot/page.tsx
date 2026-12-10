import React from "react";
import { AlertTriangle, Bot, CircleCheck, Gauge } from "lucide-react";
import { getAIConfig } from "@/lib/chatbot/config";
import { resolveChatMode } from "@/lib/chatbot/service";
import { getChatbotSettings } from "@/lib/chatbot/settings";
import { ChatbotSettingsForm } from "@/components/admin/ChatbotSettingsForm";

export const revalidate = 0;

const MODE_COPY: Record<string, { title: string; body: string; tone: string }> = {
  live: {
    title: "Live AI provider active",
    body: "Requests are answered by the configured provider adapter.",
    tone: "bg-emerald-50 text-emerald-800 border-emerald-100",
  },
  demo: {
    title: "Demo mode active",
    body: "Answers are assembled from published website content and clearly labelled. No API key required.",
    tone: "bg-[#E9F1E8] text-[#104D38] border-[#D7E7D6]",
  },
  disabled: {
    title: "AI generation disabled",
    body: "Visitors get a friendly static response with navigation options. No provider is called.",
    tone: "bg-amber-50 text-amber-800 border-amber-100",
  },
};

export default async function AdminChatbotPage() {
  const settings = await getChatbotSettings();
  const aiConfig = getAIConfig();
  const mode = await resolveChatMode(aiConfig);
  const copy = MODE_COPY[mode] || MODE_COPY.disabled;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/5">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5C775F] block">
            DIGITAL ASSISTANT
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight">
            Chatbot Settings
          </h1>
          <p className="text-xs sm:text-sm text-[#6A716B] mt-0.5">
            Control availability, welcome copy, suggested questions and abuse limits for the
            website assistant.
          </p>
        </div>
      </div>

      {/* Current mode */}
      <div
        className={`flex items-start gap-3 rounded-2xl border px-5 py-4 ${copy.tone}`}
      >
        <Bot className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} />
        <div className="min-w-0">
          <p className="text-sm font-bold">{copy.title}</p>
          <p className="text-xs leading-5 opacity-80">{copy.body}</p>
          {aiConfig.issues.length > 0 && (
            <p className="mt-1.5 flex items-start gap-1.5 text-[11.5px] font-semibold opacity-90">
              <AlertTriangle className="mt-[1px] h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              Check environment variables: {aiConfig.issues.join(", ")}
            </p>
          )}
        </div>
      </div>

      {/* Quick facts */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-5 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#EAF2F5] text-[#1B6549] flex items-center justify-center">
            <Gauge className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider font-bold text-[#6A716B]">
              Rate limit
            </p>
            <p className="text-sm font-bold text-[#242824]">
              {settings.rateLimitPerMinute} messages / minute
            </p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-5 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#EAF2F5] text-[#1B6549] flex items-center justify-center">
            <CircleCheck className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider font-bold text-[#6A716B]">
              Lead capture
            </p>
            <p className="text-sm font-bold text-[#242824]">
              {settings.leadGeneration ? "Enabled" : "Disabled"}
            </p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-5 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#EAF2F5] text-[#1B6549] flex items-center justify-center">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider font-bold text-[#6A716B]">
              Max message
            </p>
            <p className="text-sm font-bold text-[#242824]">
              {settings.maxMessageLength} characters
            </p>
          </div>
        </div>
      </div>

      <ChatbotSettingsForm settings={settings} />
    </div>
  );
}
