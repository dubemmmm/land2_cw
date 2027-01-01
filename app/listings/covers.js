import { isThumbnail, realPhoto } from "@/lib/plot";

// A cover used by several plots is a stock card, not a picture of any of them.
// Pictures are told apart by file name, which Airtable keeps per upload.
const fileOf = (src) => String(src || "").split("/").pop();

export function stockCovers(listings) {
  const uses = new Map();
  for (const listing of listings) {
    const own = realPhoto(listing.photos);
    if (own) uses.set(fileOf(own), (uses.get(fileOf(own)) || 0) + 1);
  }
  return new Set([...uses].filter(([, count]) => count > 2).map(([file]) => file));
}

// A plot's own pictures, with stock cards and placeholders left out.
export function ownPhotos(listing, stock) {
  return (listing.photos || []).filter((src) => realPhoto([src]) && !stock.has(fileOf(src)));
}

// The thumbnail cards kept among a plot's pictures: shown after its photos, never as its cover.
export function thumbnailCards(listing) {
  return (listing.photos || []).filter(isThumbnail);
}

// Only what a card shows: several hundred listings are sent to the browser at once.
export function forCard(listing, stock) {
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
    photo: ownPhotos(listing, stock)[0] || null,
    sourceId: listing.sourceId,
    listedAt: listing.listedAt
  };
}
