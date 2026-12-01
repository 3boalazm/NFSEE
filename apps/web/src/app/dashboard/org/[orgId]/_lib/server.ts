import "server-only";
import { cache } from "react";
import { ApiError, authedApi } from "@/lib/api.server";
import type { Org } from "./types";

/**
 * Loads the organization once per request (layout + page share it).
 * Returns null when the user is not a member (403) or the org doesn't exist.
 */
export const getOrg = cache(async (orgId: string): Promise<Org | null> => {
  try {
    return await authedApi<Org>(`/organizations/${encodeURIComponent(orgId)}`);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 403 || e.status === 404 || e.status === 400)) return null;
    throw e;
  }
});

/** Org for admin-only pages; null means "render nothing" (the layout shows the admins-only message). */
export async function getAdminOrg(orgId: string): Promise<Org | null> {
  const org = await getOrg(orgId);
  return org && org.myRole === "ADMIN" ? org : null;
}
