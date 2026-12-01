import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProfileView } from "@/components/profile/ProfileView";
import { ApiError, serverApi } from "@/lib/api.server";
import type { PublicProfile } from "@/lib/types";

async function load(slug: string): Promise<PublicProfile | null> {
  try {
    return await serverApi<PublicProfile>(`/public/profiles/${encodeURIComponent(slug)}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export async function generateMetadata(props: PageProps<"/p/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const p = await load(slug);
  if (!p) return { title: "Profile not found" };
  const desc = [p.jobTitle, p.company].filter(Boolean).join(" · ");
  return {
    title: p.displayName,
    description: desc || undefined,
    openGraph: { title: p.displayName, description: desc, images: p.avatarUrl?.startsWith("http") ? [p.avatarUrl] : undefined },
    robots: { index: false },
  };
}

export default async function PublicProfilePage(props: PageProps<"/p/[slug]">) {
  const { slug } = await props.params;
  const sp = await props.searchParams;
  const profile = await load(slug);
  if (!profile) notFound();
  const s = typeof sp.s === "string" ? sp.s : "link";
  return (
    <main className="flex min-h-dvh flex-1">
      <ProfileView profile={profile} source={["nfc", "qr", "link"].includes(s) ? s : "link"} />
    </main>
  );
}
