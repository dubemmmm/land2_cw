import { NextResponse } from "next/server";
import { requirePortalApi } from "@/lib/auth";
import { getLandListings } from "@/lib/listingStore";

export const dynamic = "force-dynamic";

// Listings are read-only here: they are kept in line with Airtable by /api/sync/airtable.
export async function GET() {
  const { refused } = await requirePortalApi();
  if (refused) return refused;
  return NextResponse.json(await getLandListings({ summary: true }));
}
