import { notFound } from "next/navigation";
import { ApiError, authedApi } from "@/lib/api.server";
import type { ContactDetail } from "@/lib/types";
import { ContactDetailClient } from "./ContactDetailClient";

export const metadata = { title: "Contact" };

export default async function ContactPage(props: PageProps<"/dashboard/contacts/[id]">) {
  const { id } = await props.params;
  let contact: ContactDetail;
  try {
    contact = await authedApi<ContactDetail>(`/contacts/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 403 || e.status === 400)) notFound();
    throw e;
  }
  return <ContactDetailClient initial={contact} />;
}
