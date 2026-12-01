"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui";
import { useI18n } from "@/i18n/client";
import { reportBrowserError } from "@/lib/report-error";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useI18n();

  useEffect(() => {
    reportBrowserError(error);
  }, [error]);

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-8 text-center" role="alert">
        <TriangleAlert className="mx-auto mb-4 size-10 text-amber-600" />
        <h1 className="text-lg font-semibold">{t.errors.title}</h1>
        <p className="mt-2 text-sm text-muted">{t.errors.body}</p>
        <div className="mt-6 flex flex-col items-center gap-3">
          <Button onClick={() => retry()}>{t.errors.retry}</Button>
          <Link href="/" className="text-sm text-muted underline underline-offset-2 hover:text-foreground">
            {t.errors.home}
          </Link>
        </div>
      </div>
    </main>
  );
}
