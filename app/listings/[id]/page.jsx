import { headers } from "next/headers";
import { notFound } from "next/navigation";
import AppShell from "@/components/AppShell";
import ListingDescription from "./ListingDescription";
import { getAdminSession } from "@/lib/auth";
import { getAreaStats } from "@/lib/listingStats";
import { getLandListing, getLandListings } from "@/lib/listingStore";
import { formatDate } from "@/lib/metrics";
import { getAgentFor, getPlaces, viewsFor } from "@/lib/placeStore";
import { formatSqm, headlinePrice } from "@/lib/plot";
import { forCard, ownPhotos, stockCovers, thumbnailCards } from "../covers";
import PlotDetail from "./PlotDetail";

export const dynamic = "force-dynamic";
// One of the widths the site's image resizer makes.
const PREVIEW_WIDTH = 828;

// The page title, and the card a chat app or social site shows when the plot's
// link is shared: its picture, its title, and the price, size and place.
export async function generateMetadata({ params }) {
  const { id } = await params;
  const listing = await getLandListing(id);
  if (!listing) return {};

  const price = headlinePrice(listing);
  const where = listing.estate && listing.estate !== listing.neighborhoodName ? `${listing.estate}, ${listing.neighborhoodName}` : listing.neighborhoodName;
  const summary = [
    [price.value, listing.sizeSqm ? `${formatSqm(listing.sizeSqm)} m²` : ""].filter(Boolean).join(" for ") || "Land",
    `in ${where}, Lagos.`,
    [listing.landUse, listing.titleDocument].filter(Boolean).join(", "),
  ].filter(Boolean).join(" ").replace(/([^.])$/, "$1.");
  const description = `${summary} ${listing.offerType === "Sale" ? "For sale" : `For ${listing.offerType.toLowerCase()}`} through CW Real Estate.`;

  // The plot's own picture; without one, a view of its part of the area.
  const picture = listing.photos[0] || viewsFor(listing, await getPlaces(), 1)?.photos[0] || null;
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") || requestHeaders.get("host") || "";
  const base = String(process.env.APP_URL || "").trim().replace(/\/+$/, "") || (host ? `${/^(localhost|127\.)/.test(host) ? "http" : "https"}://${host}` : "");
  const url = base ? `${base}/listings/${listing.id}` : undefined;
  // A small copy served by the site itself (about 60 KB, against 230 KB for the
  // original): WhatsApp sends a bare link when the picture is slow to arrive.
  const image = picture && base ? `${base}/_next/image?url=${encodeURIComponent(picture)}&w=${PREVIEW_WIDTH}&q=75` : picture;

  return {
    title: `${listing.title} — Squaremeter by CW`,
    description,
    alternates: url ? { canonical: url } : undefined,
    openGraph: {
      type: "website",
      siteName: "Squaremeter by CW",
      title: listing.title,
      description,
      url,
      locale: "en_NG",
      images: image ? [{ url: image, alt: listing.photos[0] ? listing.title : `A view of ${where}` }] : undefined
    },
    twitter: { card: image ? "summary_large_image" : "summary", title: listing.title, description, images: image ? [image] : undefined }
  };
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
        cards={thumbnailCards(listing)}
        // A plot with no picture of its own is shown its part of the area, and told so.
        areaViews={photos.length ? null : viewsFor(listing, places)}
        agent={agent}
        facts={facts}
        area={area ? { median: area.median, low: area.lowerQuartile, high: area.upperQuartile, pricedCount: area.pricedCount, count: area.count, recentMonths: area.recentOnly ? area.priceWindowMonths : 0 } : null}
        areaCount={inArea.length}
        similar={similar.map((item) => forCard(item, stock))}
        similarBySize={listing.sizeSqm > 0}
      >
        {listing.description ? <ListingDescription text={listing.description} /> : null}
      </PlotDetail>
    </AppShell>
  );
}
