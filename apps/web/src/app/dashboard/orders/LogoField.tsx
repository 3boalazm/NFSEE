"use client";

import { FileText, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button, cn } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { errorMessage, uploadDesign } from "@/lib/api.client";

export interface OrderLogo {
  url: string;
  name: string;
  type: string;
}

const MAX_BYTES = 4 * 1024 * 1024;
const ACCEPT = "image/png,image/jpeg,image/webp,application/pdf";

/** Preview of an attached logo: the image itself, or a file icon for PDFs. */
export function LogoPreview({ logo, className }: { logo: OrderLogo; className?: string }) {
  const isPdf = logo.type === "application/pdf" || logo.url.toLowerCase().endsWith(".pdf");
  return (
    <a href={logo.url} target="_blank" rel="noreferrer" className={cn("flex min-w-0 items-center gap-3 rounded-lg border border-border bg-surface p-2 hover:bg-black/[0.02]", className)}>
      {isPdf ? (
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-red-50 text-red-700">
          <FileText className="size-6" />
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- uploads come from Blob or local disk; no fixed host for next/image
        <img src={logo.url} alt="" className="h-14 w-14 shrink-0 rounded-md bg-[conic-gradient(#eee_25%,#fff_0_50%,#eee_0_75%,#fff_0)] bg-[length:12px_12px] object-contain" />
      )}
      <span className="min-w-0 truncate text-sm font-medium" dir="auto">
        {logo.name}
      </span>
    </a>
  );
}

/**
 * Optional logo / design upload (PNG, JPG, WebP or PDF up to 4 MB). Uploads right away and
 * reports the stored file; `onChange(null)` removes it.
 */
export function LogoField({ value, onChange, disabled }: { value: OrderLogo | null; onChange: (logo: OrderLogo | null) => void | Promise<void>; disabled?: boolean }) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    setError(null);
    if (file.size > MAX_BYTES) return setError(t.orders.logoTooBig);
    setBusy(true);
    try {
      const saved = await uploadDesign(file);
      await onChange({ url: saved.url, name: saved.name, type: saved.type });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setError(null);
    setBusy(true);
    try {
      await onChange(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      {value ? (
        <div className="flex flex-wrap items-center gap-2">
          <LogoPreview logo={value} className="min-w-0 flex-1" />
          <Button type="button" variant="secondary" size="sm" onClick={() => input.current?.click()} disabled={disabled || busy}>
            <Upload className="size-4" /> {t.orders.logoReplace}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={remove} disabled={disabled || busy} aria-label={t.orders.logoRemove}>
            <X className="size-4" /> {t.orders.logoRemove}
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={disabled || busy}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border px-4 py-5 text-sm text-muted transition-colors hover:bg-black/[0.02] disabled:opacity-60"
        >
          <Upload className="size-4" />
          {busy ? t.orders.logoUploading : t.orders.logoAdd}
        </button>
      )}
      <input ref={input} type="file" accept={ACCEPT} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <p className="text-xs text-muted">{t.orders.logoHint}</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
