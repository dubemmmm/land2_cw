import { notFound } from "next/navigation";
import AppShell from "@/components/AppShell";
import { getAdminSession, getPortalSession } from "@/lib/auth";
import { loadMarket } from "@/lib/landBible";
import { getAreaStats } from "@/lib/listingStats";
import { getLandListings } from "@/lib/listingStore";
import { getNeighborhood, getNeighborhoods } from "@/lib/neighborhoodStore";
import { getPlaces } from "@/lib/placeStore";
import { getClientResources } from "@/lib/resourceStore";
import LocationDetailClient from "./LocationDetailClient";

export const dynamic = "force-dynamic";

export default async function LocationDetailPage({ params }) {
  const { id } = await params;
  // Anyone can read an area page. Team notes and research documents are for
  // people with an account, so a visitor who is not signed in is not sent them.
  const [found, session] = await Promise.all([getNeighborhood(id), getPortalSession()]);
  if (!found) notFound();
  const neighborhood = session ? found : { ...found, notes: [] };
  const [marketData, areaStats, admin, resources, neighborhoods, listings, places] = await Promise.all([
    loadMarket(),
    getAreaStats(id),
    getAdminSession(),
    session ? getClientResources({ targetType: "neighborhood", targetId: id }) : [],
    getNeighborhoods(),
    getLandListings({ summary: true }),
    getPlaces()
  ]);
  // CW's own pictures of the area and what is in it, where Airtable has them.
  const place = places.area(id);
  const market = marketData.profile(id);
  const locationListings = listings.filter((listing) => listing.neighborhoodId === id);
  // Naira price per m² for every neighbourhood, so the budget drawing can compare this one with the rest.
  const pricedLocations = neighborhoods
    .map((item) => ({ item, profile: item.id === id ? market : marketData.profile(item.id) }))
    .filter(({ profile }) => profile && Number(profile.priceValue) > 0 && profile.trendCurrency !== "USD")
    .map(({ item, profile }) => ({
      id: item.id,
      name: item.name,
      href: `/locations/${item.id}`,
      priceValue: profile.priceValue
    }));

  return (
    <AppShell active="map">
      <LocationDetailClient
        neighborhood={neighborhood}
        place={place ? { name: place.name, facts: place.facts, photos: place.photos } : null}
        neighborhoods={neighborhoods}
        market={market}
        areaStats={areaStats}
        resources={resources}
        locationListings={locationListings}
        pricedLocations={pricedLocations}
        isAdmin={Boolean(admin)}
      />
    </AppShell>
  );
}
