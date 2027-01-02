import AppShell from "@/components/AppShell";
import { getAdminSession } from "@/lib/auth";
import { getListingStats } from "@/lib/listingStats";
import { getLandListings } from "@/lib/listingStore";
import { getNeighborhoods } from "@/lib/neighborhoodStore";
import { getPlaces } from "@/lib/placeStore";
import { forCard, stockCovers } from "./covers";
import ListingsTemplate from "./ListingsTemplate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Find land — Squaremeter by CW" };

// Open to everyone: no account is needed to look through the plots.
export default async function ListingsPage({ searchParams }) {
  const params = (await searchParams) || {};
  const admin = await getAdminSession();
  const [listings, stats, neighborhoods, places] = await Promise.all([
    getLandListings({ summary: true, withReference: Boolean(admin) }),
    getListingStats(),
    getNeighborhoods(),
    getPlaces()
  ]);

  const areas = neighborhoods.map((neighborhood) => {
    const center = neighborhood.geometry?.center;
    return {
      id: neighborhood.id,
      name: neighborhood.name,
      center: Array.isArray(center) && center.length === 2 ? center.map(Number) : null,
      median: stats.areas[neighborhood.id]?.median || null
    };
  });

  // The estates and areas CW has ticked as featured in Airtable, each with its
  // own picture when it has one. Their plots are counted in the browser.
  const featured = places.featured().slice(0, 8).map((place) => ({
    id: place.id,
    name: place.name,
    areaId: place.areaId,
    kind: place.kind,
    areaName: neighborhoods.find((neighborhood) => neighborhood.id === place.areaId)?.name || "",
    photo: place.photos.find((photo) => !photo.label)?.url || ""
  }));

  const stock = stockCovers(listings);

  return (
    <AppShell active="listings" bleed>
      <ListingsTemplate
        listings={listings.map((listing) => forCard(listing, stock))}
        areas={areas}
        featured={featured}
        fx={stats.fx}
        initialArea={typeof params.location === "string" ? params.location : "all"}
        initialBudget={typeof params.budget === "string" ? Number(params.budget) || 0 : 0}
        initialUse={typeof params.use === "string" ? params.use : ""}
        initialPart={typeof params.part === "string" ? params.part : ""}
        isAdmin={Boolean(admin)}
      />
    </AppShell>
  );
}
