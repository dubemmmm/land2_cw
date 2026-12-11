import { NextResponse } from "next/server";
import { requirePortalApi } from "@/lib/auth";
import { getLandListing } from "@/lib/listingStore";

export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  const { refused } = await requirePortalApi();
  if (refused) return refused;
  const { id } = await params;
  const listing = await getLandListing(id);
  if (!listing) return NextResponse.json({ error: "Listing not found" }, { status: 404 });
  return NextResponse.json(listing);
}
