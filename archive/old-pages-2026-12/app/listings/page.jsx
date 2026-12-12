import AppShell from "@/components/AppShell";
import { getAdminSession } from "@/lib/auth";
import { getListingStats } from "@/lib/listingStats";
import { getLandListings } from "@/lib/listingStore";
import { getNeighborhoods } from "@/lib/neighborhoodStore";
import FindLandClient from "./FindLandClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Find land — Squaremeter by CW" };

// Open to everyone: no account is needed to look through the plots.
export default async function ListingsPage({ searchParams }) {
  const params = (await searchParams) || {};
  const admin = await getAdminSession();
  const [listings, stats, neighborhoods] = await Promise.all([
    // Only the admin is sent the references, to search by.
    getLandListings({ summary: true, withReference: Boolean(admin) }),
    getListingStats(),
    getNeighborhoods()
  ]);

  // One entry per area for the area picker, the map and each row's comparison,
  // plus the figures for Lagos as a whole under the id "all-lagos".
  const areas = neighborhoods.map((neighborhood) => {
    const area = stats.areas[neighborhood.id];
    const center = neighborhood.geometry?.center;
    return {
      id: neighborhood.id,
      name: neighborhood.name,
      center: Array.isArray(center) && center.length === 2 ? center.map(Number) : null,
      count: area?.count || 0,
      median: area?.median || null,
      q1: area?.lowerQuartile || null,
      q3: area?.upperQuartile || null
    };
  }).concat({ id: "all-lagos", name: "Lagos", center: null, count: stats.all.count, median: stats.all.median, q1: stats.all.lowerQuartile, q3: stats.all.upperQuartile });

  return (
    <AppShell active="listings">
      <FindLandClient
        listings={listings.map(forList)}
        areas={areas}
        fx={stats.fx}
        initialArea={typeof params.location === "string" ? params.location : "all"}
        initialBudget={typeof params.budget === "string" ? Number(params.budget) || 0 : 0}
        isAdmin={Boolean(admin)}
      />
    </AppShell>
  );
}

// Only what a row shows: several hundred listings are sent to the browser at once.
function forList(listing) {
  return {
    id: listing.id,
    title: listing.title,
    neighborhoodId: listing.neighborhoodId,
    neighborhoodName: listing.neighborhoodName,
    estate: listing.estate,
    sizeSqm: listing.sizeSqm,
    landUse: listing.landUse,
    offerType: listing.offerType,
    askingPrice: listing.askingPrice,
    pricePerSqm: listing.pricePerSqm,
    priceAmount: listing.priceAmount,
    priceCurrency: listing.priceCurrency,
    priceBasis: listing.priceBasis,
    quotedNaira: listing.quotedNaira,
    converted: listing.converted,
    titleDocument: listing.titleDocument,
    listingStatus: listing.listingStatus,
    workflowStatus: listing.workflowStatus,
    photos: listing.photos.slice(0, 1),
    sourceId: listing.sourceId,
    listedAt: listing.listedAt
  };
}
