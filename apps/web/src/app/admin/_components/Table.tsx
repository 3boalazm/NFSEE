import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { nf, qs } from "./shared";

// Server-compatible building blocks (no hooks), usable from server pages and client components.

export function TableShell({ children, minWidth = 760 }: { children: React.ReactNode; minWidth?: number }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm" style={{ minWidth }}>
          {children}
        </table>
      </div>
    </div>
  );
}

export function Th({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return (
    <th className={`border-b border-border bg-black/[0.02] px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted ${className}`}>
      {children}
    </th>
  );
}

export function Td({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return <td className={`border-b border-border px-4 py-3 align-top ${className}`}>{children}</td>;
}

export function EmptyRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-12 text-center text-sm text-muted">
        {children}
      </td>
    </tr>
  );
}

/** Prev/next pagination that keeps the current filters in the URL. */
export function Pager({
  basePath,
  params,
  page,
  pageSize,
  total,
}: {
  basePath: string;
  params: Record<string, string | undefined>;
  page: number;
  pageSize: number;
  total: number;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize + 1;
  const from = start > total ? 0 : start;
  const to = start > total ? 0 : Math.min(total, page * pageSize);
  const href = (p: number) => `${basePath}${qs({ ...params, page: p > 1 ? p : undefined })}`;
  const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-3 text-sm font-medium hover:bg-black/[0.03]";
  const off = "inline-flex h-8 items-center gap-1 rounded-lg border border-border px-3 text-sm font-medium opacity-40";
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
      <span>
        {nf.format(from)}–{nf.format(to)} of {nf.format(total)}
      </span>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} className={btn}>
            <ChevronLeft className="size-4" /> Prev
          </Link>
        ) : (
          <span className={off}>
            <ChevronLeft className="size-4" /> Prev
          </span>
        )}
        <span className="tabular-nums">
          Page {page} / {pages}
        </span>
        {page < pages ? (
          <Link href={href(page + 1)} className={btn}>
            Next <ChevronRight className="size-4" />
          </Link>
        ) : (
          <span className={off}>
            Next <ChevronRight className="size-4" />
          </span>
        )}
      </div>
    </div>
  );
}

/** Plain GET form: filters live in the URL and work without client JS. */
export function FilterForm({ action, children, clearHref }: { action: string; children: React.ReactNode; clearHref?: string }) {
  return (
    <form action={action} method="get" className="mb-4 flex flex-wrap items-end gap-2">
      {children}
      <button type="submit" className="inline-flex h-10 items-center rounded-lg bg-foreground px-4 text-sm font-medium text-white hover:bg-foreground/90">
        Apply
      </button>
      {clearHref && (
        <Link href={clearHref} className="inline-flex h-10 items-center rounded-lg px-3 text-sm text-muted hover:bg-black/5">
          Clear
        </Link>
      )}
    </form>
  );
}
