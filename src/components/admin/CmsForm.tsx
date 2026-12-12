"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useFormStatus } from "react-dom";
import { Check, Loader2, Save } from "lucide-react";

type SaveStatus = "idle" | "saving" | "saved" | "error";

/**
 * Status is shared with any <SaveButton> rendered inside the form so the
 * button itself can flip to "Saving…"/"Saved" while the toast below carries
 * the same message for the rest of the page.
 */
const SaveStatusContext = createContext<SaveStatus>("idle");

type CmsFormProps = {
  /** The server action that persists the form data. */
  action: (formData: FormData) => Promise<void>;
  children: ReactNode;
  className?: string;
  /** Shown in the confirmation toast after a successful save. */
  successMessage?: string;
};

/**
 * Wrapper for the admin CMS forms (homepage editor, services, settings, …).
 *
 * The underlying server actions work, but they take seconds against the
 * remote database and previously rendered NO feedback at all — clicking
 * "Save Changes" looked dead. This wrapper:
 *   - blocks double submits while one is in flight,
 *   - flips the submit button to a disabled "Saving…" state immediately,
 *   - shows a "Saved" confirmation (or a red failure line) afterwards.
 *
 * The server action is still awaited exactly as before, so its
 * revalidatePath/revalidatePublicContent behaviour is unchanged.
 */
export function CmsForm({
  action,
  children,
  className,
  successMessage = "Changes saved",
}: CmsFormProps) {
  const [status, setStatus] = useState<SaveStatus>("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function scheduleReset(next: SaveStatus, ms: number) {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setStatus(next), ms);
  }

  async function handleFormAction(formData: FormData) {
    if (status === "saving") return;
    setStatus("saving");
    try {
      await action(formData);
      setStatus("saved");
      scheduleReset("idle", 5000);
    } catch (err) {
      // Server-action failures reject here instead of blowing away the page,
      // so the admin keeps their typed input and sees an explicit message.
      console.error("CMS save failed:", err);
      setStatus("error");
      scheduleReset("idle", 8000);
    }
  }

  return (
    <SaveStatusContext.Provider value={status}>
      <form action={handleFormAction} className={className}>
        {children}
      </form>
      <div role="status" aria-live="polite" className="sr-only">
        {status === "saved" ? successMessage : status === "error" ? "Save failed" : ""}
      </div>
      {status === "saved" && (
        <div
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl border shadow-lg bg-white text-xs font-bold border-emerald-200 text-emerald-700"
        >
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{successMessage}</span>
        </div>
      )}
      {status === "error" && (
        <div
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl border shadow-lg bg-white text-xs font-bold border-red-200 text-red-600"
          role="alert"
        >
          <span>Could not save — please try again.</span>
        </div>
      )}
    </SaveStatusContext.Provider>
  );
}

type SaveButtonProps = {
  /** Button label; falls back to "Save Changes". */
  children?: ReactNode;
  /** Leading icon node, e.g. <Save className="w-3.5 h-3.5" />. */
  icon?: ReactNode;
  /** Keep the page's own classes so the button looks exactly as before. */
  className?: string;
};

/**
 * Submit button for use inside a <CmsForm>.
 *
 * The pending state comes from useFormStatus (React tracks the parent
 * form's submission at the host level, so "Saving…" flips the instant the
 * click lands — setState inside the action itself is batched by React and
 * would not render until the action settles). The saved/error states come
 * from the surrounding <CmsForm> context.
 */
export function SaveButton({
  children = "Save Changes",
  icon,
  className = "px-6 py-2.5 rounded-xl bg-[#104D38] hover:bg-[#175840] text-white text-xs font-bold transition-all shadow-sm flex items-center gap-2",
}: SaveButtonProps) {
  const { pending } = useFormStatus();
  const status = useContext(SaveStatusContext);
  const saved = !pending && status === "saved";

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={`${className} disabled:opacity-60 disabled:cursor-not-allowed`}
    >
      {pending ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
      ) : saved ? (
        <Check className="w-3.5 h-3.5" aria-hidden="true" />
      ) : (
        icon ?? <Save className="w-3.5 h-3.5" aria-hidden="true" />
      )}
      <span>{pending ? "Saving…" : saved ? "Saved" : children}</span>
    </button>
  );
}
