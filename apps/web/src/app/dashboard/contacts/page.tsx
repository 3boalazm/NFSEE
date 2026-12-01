import { authedApi } from "@/lib/api.server";
import type { Contact, Paged } from "@/lib/types";
import { ContactsClient } from "./ContactsClient";
import { PAGE_SIZE, filtersToQuery, parseFilters } from "./filters";

export const metadata = { title: "Contacts" };

export default async function ContactsPage(props: PageProps<"/dashboard/contacts">) {
  const filters = parseFilters(await props.searchParams);
  const qs = filtersToQuery(filters);
  const data = await authedApi<Paged<Contact> & { tags: string[] }>(
    `/contacts?${qs}${qs ? "&" : ""}pageSize=${PAGE_SIZE}`,
  );
  return <ContactsClient data={data} filters={filters} />;
}
