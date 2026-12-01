import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

/**
 * NFC / QR entry point. The NDEF URL is https://host/c/{token}; the printed QR adds ?s=qr.
 * Resolves the card server-side, records the open, then redirects to the profile.
 * Suspended / retired / unclaimed cards never redirect to a profile.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/c/[token]">) {
  const { token } = await ctx.params;
  const isQr = ["qr", "q"].includes(req.nextUrl.searchParams.get("s") ?? "");
  const existingVid = req.cookies.get("nfsee_vid")?.value;
  const vid = existingVid ?? randomUUID().replace(/-/g, "");

  let status = "NOT_FOUND";
  let slug: string | undefined;
  try {
    const res = await fetch(`${API_URL}/public/cards/${encodeURIComponent(token)}/resolve${isQr ? "?s=qr" : ""}`, {
      cache: "no-store",
      headers: {
        "x-visitor-id": vid,
        "x-forwarded-for": req.headers.get("x-forwarded-for") ?? "",
        "user-agent": req.headers.get("user-agent") ?? "",
      },
    });
    if (res.ok) ({ status, slug } = await res.json());
  } catch {
    status = "ERROR";
  }

  const target =
    status === "OK" && slug
      ? new URL(`/p/${slug}?s=${isQr ? "qr" : "nfc"}`, req.url)
      : new URL(`/card-status?status=${status}`, req.url);

  const response = NextResponse.redirect(target, 302);
  response.headers.set("Cache-Control", "no-store");
  if (!existingVid) {
    response.cookies.set("nfsee_vid", vid, { path: "/", maxAge: 60 * 60 * 24 * 180, sameSite: "lax", httpOnly: false });
  }
  return response;
}
