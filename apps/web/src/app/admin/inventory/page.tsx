import Link from "next/link";
import { Badge, PageHeader } from "@/components/ui";
import { authedApi } from "@/lib/api.server";
import type { Paged } from "@/lib/types";
import { EmptyRow, TableShell, Td, Th } from "../_components/Table";
import { fmtDate, humanize, type MaterialOption, nf, type OrgOption } from "../_components/shared";
import { CreateBatch } from "./CreateBatch";

export const metadata = { title: "Inventory" };

interface Batch {
  id: string;
  name: string;
  chipType: string;
  cardType: string;
  materialId: string | null;
  materialName: { en: string; ar: string } | null;
  quantity: number;
  notes: string | null;
  createdAt: string;
  order: { id: string; number: string } | null;
  _count: { cards: number };
}

interface StockRow {
  materialId: string;
  nameEn: string;
  nameAr: string;
  enabled: boolean;
  inCatalog: boolean;
  available: number;
  reserved: number;
}

export default async function InventoryPage() {
  const [batches, orgs, settings, stock] = await Promise.all([
    authedApi<Batch[]>("/admin/card-batches"),
    authedApi<Paged<OrgOption>>("/admin/organizations?pageSize=200"),
    authedApi<{ materials: MaterialOption[] }>("/admin/settings/orders"),
    authedApi<StockRow[]>("/admin/inventory/stock"),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hardware inventory"
        subtitle="Create production batches of NFC cards per material and export the encoding sheet for the factory. Orders are filled from the stock of the material the customer picked."
      />

      <div>
        <h2 className="mb-3 font-semibold">Stock by material</h2>
        <TableShell minWidth={560}>
          <thead>
            <tr>
              <Th>Material</Th>
              <Th className="text-right">Available</Th>
              <Th className="text-right">Reserved for orders</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {stock.length === 0 && <EmptyRow colSpan={4}>No materials yet. Add them in Settings.</EmptyRow>}
            {stock.map((s) => (
              <tr key={s.materialId} className="hover:bg-black/[0.015]">
                <Td>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{s.nameEn}</span>
                    {s.nameAr && s.nameAr !== s.nameEn && (
                      <span className="text-sm text-muted" dir="rtl">
                        {s.nameAr}
                      </span>
                    )}
                    {!s.inCatalog ? <Badge color="red">Removed from catalog</Badge> : !s.enabled && <Badge>Hidden</Badge>}
                  </div>
                </Td>
                <Td className={s.available === 0 ? "text-right font-medium tabular-nums text-red-600" : "text-right tabular-nums"}>{nf.format(s.available)}</Td>
                <Td className="text-right tabular-nums text-muted">{nf.format(s.reserved)}</Td>
                <Td className="text-right">
                  <Link href={`/admin/cards?materialId=${encodeURIComponent(s.materialId)}&status=UNASSIGNED`} className="whitespace-nowrap text-sm font-medium hover:underline">
                    View cards →
                  </Link>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      </div>

      <CreateBatch orgs={orgs.items.map((o) => ({ id: o.id, name: o.name }))} materials={settings.materials} />

      <div>
        <h2 className="mb-3 font-semibold">Batches</h2>
        <TableShell minWidth={720}>
          <thead>
            <tr>
              <Th>Batch</Th>
              <Th>Material</Th>
              <Th>Chip</Th>
              <Th className="text-right">Ordered</Th>
              <Th className="text-right">Cards</Th>
              <Th>Created</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {batches.length === 0 && <EmptyRow colSpan={7}>No batches yet. Create the first production run above.</EmptyRow>}
            {batches.map((b) => (
              <tr key={b.id} className="hover:bg-black/[0.015]">
                <Td>
                  <div className="font-medium">{b.name}</div>
                  {b.order && (
                    <Link href={`/admin/orders/${b.order.id}`} className="mt-0.5 inline-block text-xs font-medium text-amber-800 hover:underline">
                      Made for {b.order.number} →
                    </Link>
                  )}
                  {b.notes && (
                    <div className="mt-0.5 max-w-xs truncate text-xs text-muted" title={b.notes}>
                      {b.notes}
                    </div>
                  )}
                </Td>
                <Td>{b.materialName?.en || b.materialName?.ar || humanize(b.cardType)}</Td>
                <Td className="font-mono text-xs">{b.chipType}</Td>
                <Td className="text-right tabular-nums">{nf.format(b.quantity)}</Td>
                <Td className="text-right tabular-nums">{nf.format(b._count.cards)}</Td>
                <Td className="whitespace-nowrap text-muted">{fmtDate(b.createdAt)}</Td>
                <Td className="text-right">
                  <Link href={`/admin/cards?batchId=${b.id}`} className="whitespace-nowrap text-sm font-medium hover:underline">
                    View cards →
                  </Link>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      </div>
    </div>
  );
}
