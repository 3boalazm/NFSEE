import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { authedApi } from "@/lib/api.server";
import type { Paged } from "@/lib/types";
import { EmptyRow, TableShell, Td, Th } from "../_components/Table";
import { fmtDate, humanize, nf, type OrgOption } from "../_components/shared";
import { CreateBatch } from "./CreateBatch";

export const metadata = { title: "Inventory" };

interface Batch {
  id: string;
  name: string;
  chipType: string;
  cardType: string;
  quantity: number;
  notes: string | null;
  createdAt: string;
  _count: { cards: number };
}

export default async function InventoryPage() {
  const [batches, orgs] = await Promise.all([
    authedApi<Batch[]>("/admin/card-batches"),
    authedApi<Paged<OrgOption>>("/admin/organizations?pageSize=200"),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hardware inventory"
        subtitle="Create production batches of NFC cards and export the encoding sheet for the factory."
      />

      <CreateBatch orgs={orgs.items.map((o) => ({ id: o.id, name: o.name }))} />

      <div>
        <h2 className="mb-3 font-semibold">Batches</h2>
        <TableShell minWidth={720}>
          <thead>
            <tr>
              <Th>Batch</Th>
              <Th>Chip</Th>
              <Th>Card type</Th>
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
                  {b.notes && <div className="mt-0.5 max-w-xs truncate text-xs text-muted" title={b.notes}>{b.notes}</div>}
                </Td>
                <Td className="font-mono text-xs">{b.chipType}</Td>
                <Td>{humanize(b.cardType)}</Td>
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
