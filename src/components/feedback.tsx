"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { messageFromError } from "@/lib/errors";

type Tone = "ok" | "error";

const ToastContext = createContext<(message: string, tone?: Tone) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string; tone: Tone }[]>([]);
  const push = useCallback((message: string, tone: Tone = "ok") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((current) => [...current, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 4200);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <p
            key={toast.id}
            role={toast.tone === "error" ? "alert" : "status"}
            className={`pointer-events-auto max-w-md rounded-full px-4 py-2 text-sm shadow-card ${
              toast.tone === "error" ? "bg-clay text-white" : "bg-ink text-white"
            }`}
          >
            {toast.message}
          </p>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useBusy() {
  const push = useToast();
  const [pending, setPending] = useState<string | null>(null);

  async function run(key: string, action: () => Promise<void>, success?: string) {
    setPending(key);
    try {
      await action();
      if (success) push(success);
      return true;
    } catch (error) {
      push(messageFromError(error), "error");
      return false;
    } finally {
      setPending(null);
    }
  }

  return { pending, run };
}

export function LoadingBlock({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      <div className="h-28 animate-pulse rounded-2xl bg-[#efe8da]" />
      <div className="h-28 animate-pulse rounded-2xl bg-[#efe8da]" />
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-card/70 px-5 py-10 text-center">
      <h2 className="font-serif text-2xl text-ink">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-mist">{body}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

const tones: Record<string, string> = {
  available: "bg-[#e5f3eb] text-mossdark",
  reserved: "bg-[#f8efd8] text-amberink",
  on_loan: "bg-[#e7eef8] text-[#1d3f73]",
  overdue: "bg-[#f8e8e4] text-clay",
  pending: "bg-[#f8efd8] text-amberink",
  approved: "bg-[#e7eef8] text-[#1d3f73]",
  declined: "bg-[#f8e8e4] text-clay",
  cancelled: "bg-[#eeeae2] text-mist",
  returned: "bg-[#e5f3eb] text-mossdark",
};

const labels: Record<string, string> = {
  available: "Available",
  reserved: "Reserved",
  on_loan: "On loan",
  overdue: "Overdue",
  pending: "Pending",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
  returned: "Returned",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold ${tones[status] ?? "bg-[#eeeae2] text-mist"}`}
    >
      {labels[status] ?? status}
    </span>
  );
}

export function TrustedBadge() {
  return (
    <span className="inline-flex items-center rounded-full bg-[#e7f3ec] px-2 py-0.5 text-xs font-semibold text-mossdark">
      Trusted lender
    </span>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      ref.current?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="w-[min(32rem,calc(100%-2rem))] rounded-2xl p-0 shadow-card"
      onClose={onClose}
    >
      <div className="p-5 sm:p-6">
        <h2 id={titleId} className="font-serif text-2xl">
          {title}
        </h2>
        <div className="mt-4">{children}</div>
      </div>
    </dialog>
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  pending,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <p className="text-sm leading-6 text-mist">{body}</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn-danger" onClick={onConfirm} disabled={pending}>
          {pending ? "Working…" : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-clay">
          {error}
        </p>
      ) : null}
    </div>
  );
}
