import { Input, PageHeader, Select } from "@/components/ui";
import { authedApi } from "@/lib/api.server";
import type { Paged } from "@/lib/types";
import { FilterForm, Pager } from "../_components/Table";
import { CARD_STATUSES, humanize, type MaterialOption, type OrgOption, pageParam, param, qs } from "../_components/shared";
import { CardsTable, type AdminCard } from "./CardsTable";

export const metadata = { title: "Cards" };

const PAGE_SIZE = 25;

export default async function AdminCardsPage(props: PageProps<"/admin/cards">) {
  const sp = await props.searchParams;
  const q = param(sp, "q");
  const statusRaw = param(sp, "status");
  const status = CARD_STATUSES.includes(statusRaw as (typeof CARD_STATUSES)[number]) ? statusRaw : undefined;
  const batchId = param(sp, "batchId");
  const materialId = param(sp, "materialId");
  const page = pageParam(sp);

  const [cards, orgs, batches, settings] = await Promise.all([
    authedApi<Paged<AdminCard>>(`/admin/cards${qs({ q, status, batchId, materialId, page, pageSize: PAGE_SIZE })}`),
    authedApi<Paged<OrgOption>>("/admin/organizations?pageSize=200"),
    authedApi<{ id: string; name: string }[]>("/admin/card-batches"),
    authedApi<{ materials: MaterialOption[] }>("/admin/settings/orders"),
  ]);

  return (
    <div>
      <PageHeader title="Card registry" subtitle="Search any card by serial, token, owner email or organization, and handle support actions." />

      <FilterForm action="/admin/cards" clearHref={q || status || batchId || materialId ? "/admin/cards" : undefined}>
        <Input name="q" defaultValue={q} placeholder="Serial, token, owner email, organization…" className="w-full sm:w-72" />
        <Select name="status" defaultValue={status ?? ""} className="w-full sm:w-auto">
          <option value="">All statuses</option>
          {CARD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {humanize(s)}
            </option>
          ))}
        </Select>
        <Select name="materialId" defaultValue={materialId ?? ""} className="w-full sm:w-48">
          <option value="">All materials</option>
          {settings.materials.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nameEn || m.nameAr}
            </option>
          ))}
        </Select>
        <Select name="batchId" defaultValue={batchId ?? ""} className="w-full sm:w-56">
          <option value="">All batches</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </FilterForm>

      <CardsTable items={cards.items} orgs={orgs.items.map((o) => ({ id: o.id, name: o.name }))} />
      <Pager basePath="/admin/cards" params={{ q, status, batchId, materialId }} page={cards.page} pageSize={cards.pageSize} total={cards.total} />
    </div>
  );
}
