import { notFound } from "next/navigation";
import AppShell from "@/components/AppShell";
import ListingDescription from "./ListingDescription";
import { getAdminSession } from "@/lib/auth";
import { getAreaStats } from "@/lib/listingStats";
import { getLandListing, getLandListings } from "@/lib/listingStore";
import { formatDate } from "@/lib/metrics";
import { getAgentFor, getPlaces, viewsFor } from "@/lib/placeStore";
import { formatSqm } from "@/lib/plot";
import { forCard, ownPhotos, stockCovers } from "../covers";
import PlotDetail from "./PlotDetail";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const listing = await getLandListing(id);
  return listing ? { title: `${listing.title} — Squaremeter by CW` } : {};
}

export default async function ListingPage({ params }) {
  const { id } = await params;
  const [listing, admin, all] = await Promise.all([getLandListing(id), getAdminSession(), getLandListings({ summary: true })]);
  if (!listing) notFound();

  const [area, places, agent] = await Promise.all([getAreaStats(listing.neighborhoodId), getPlaces(), getAgentFor(listing)]);
  const stock = stockCovers(all);
  const photos = ownPhotos(listing, stock);
  const inArea = all.filter((item) => item.neighborhoodId === listing.neighborhoodId && (admin || item.workflowStatus === "Published"));

  // Similar means the same area and, where sizes are known, the nearest in
  // size: a buyer weighing 1,000 m² wants the other plots around 1,000 m².
  const distance = (item) => (listing.sizeSqm > 0 && item.sizeSqm > 0 ? Math.abs(Math.log(item.sizeSqm / listing.sizeSqm)) : Infinity);
  const similar = inArea
    .filter((item) => item.id !== listing.id && item.listingStatus === "Available")
    .sort((a, b) => distance(a) - distance(b) || String(b.listedAt).localeCompare(String(a.listedAt)))
    .slice(0, 4);

  const facts = [
    ["Plot size", listing.sizeSqm ? `${formatSqm(listing.sizeSqm)} m²` : "Not given as a single plot size"],
    ["Land use", listing.landUse || "Not stated in the listing"],
    ["Offer", listing.offerType],
    ["Title document", listing.titleDocument || "Not stated in the listing"],
    listing.estate && listing.estate !== listing.neighborhoodName ? ["Estate or district", listing.estate] : null,
    ["Area", listing.neighborhoodName],
    listing.listingStatus !== "Available" ? ["Status", listing.listingStatus] : null,
    ["Listed", formatDate(listing.listedAt)]
  ].filter(Boolean);

  return (
    <AppShell active="listings" bleed>
      <PlotDetail
        listing={{
          id: listing.id,
          title: listing.title,
          neighborhoodId: listing.neighborhoodId,
          neighborhoodName: listing.neighborhoodName,
          estate: listing.estate,
          sizeSqm: listing.sizeSqm,
          offerType: listing.offerType,
          listingStatus: listing.listingStatus,
          askingPrice: listing.askingPrice,
          pricePerSqm: listing.pricePerSqm,
          priceAmount: listing.priceAmount,
          priceCurrency: listing.priceCurrency,
          priceBasis: listing.priceBasis,
          quotedNaira: listing.quotedNaira,
          converted: listing.converted,
          fxRate: listing.fxRate,
          fxAsOf: listing.fxAsOf,
          agentName: listing.agentName,
          agentPhone: listing.agentPhone,
          sourceUrl: listing.sourceUrl
        }}
        photos={photos}
        // A plot with no picture of its own is shown its part of the area, and told so.
        areaViews={photos.length ? null : viewsFor(listing, places)}
        agent={agent}
        facts={facts}
        area={area ? { median: area.median, low: area.lowerQuartile, high: area.upperQuartile, pricedCount: area.pricedCount, count: area.count } : null}
        areaCount={inArea.length}
        similar={similar.map((item) => forCard(item, stock))}
        similarBySize={listing.sizeSqm > 0}
      >
        {listing.description ? <ListingDescription text={listing.description} /> : null}
      </PlotDetail>
    </AppShell>
  );
}
