import { getMeta } from "./database.js";
import { loadMarket } from "./landBible.js";
import { getListingStats } from "./listingStats.js";
import { getLandListings } from "./listingStore.js";
import { getEarlierSnapshot } from "./marketSnapshots.js";
import { getNeighborhoods } from "./neighborhoodStore.js";
import { areaPhoto } from "./photos.js";
import { getPlaces } from "./placeStore.js";
import { STANDARD_PLOT, realPhoto } from "./plot.js";

// Everything the public Briefing shows, worked out from the plots listed today.
// These are asking prices: what sellers want, not what plots sold for.

const DAY_MS = 86_400_000;
const NEW_WITHIN_DAYS = 7;
const NEW_SHOWN = 10;
// Sizes in the terms Lagos buyers use: a standard plot is 648 m².
const SIZE_GROUPS = [
  { label: "Up to 1 plot", hint: "under 700 m²", to: 700 },
  { label: "1 to 2 plots", hint: "700 to 1,400 m²", to: 1400 },
  { label: "2 to 5 plots", hint: "1,400 to 3,300 m²", to: 3300 },
  { label: "Larger", hint: "over 3,300 m²", to: Infinity }
];

export async function getBriefing(now = Date.now()) {
  const [listings, stats, neighborhoods, market, earlier, syncedAt, places] = await Promise.all([
    getLandListings({ summary: true }),
    getListingStats(),
    getNeighborhoods(),
    loadMarket(),
    getEarlierSnapshot(now).catch(() => null),
    getMeta("airtable_synced_at").catch(() => null),
    getPlaces()
  ]);
  const today = new Date(now).toISOString().slice(0, 10);
  const daysOld = (listing) => Math.round((Date.parse(today) - Date.parse(listing.listedAt)) / DAY_MS);
  const isNew = (listing) => daysOld(listing) >= 0 && daysOld(listing) <= NEW_WITHIN_DAYS;

  const areas = neighborhoods
    .map((neighborhood) => {
      const area = stats.areas[neighborhood.id];
      if (!area?.count) return null;
      const mine = listings.filter((listing) => listing.neighborhoodId === neighborhood.id);
      const then = (market.profile(neighborhood.id)?.trend || []).find((point) => !point.current && !point.projected && point.basis === "Land Bible average");
      const before = earlier?.areas[neighborhood.id];
      return {
        id: neighborhood.id,
        name: neighborhood.name,
        // A view of the area, not of any plot: CW's own where there is one,
        // else a stand-in. { src, place, more: [src], standIn } or null.
        photo: ownView(places.area(neighborhood.id), neighborhood.name) || pick(areaPhoto(neighborhood.id, 960)),
        count: area.count,
        pricedCount: mine.filter((listing) => listing.askingPrice > 0).length,
        newCount: mine.filter(isNew).length,
        median: area.median,
        low: area.lowerQuartile,
        high: area.upperQuartile,
        standardPlot: area.median ? area.median * STANDARD_PLOT.sqm : null,
        medianSize: area.medianSize,
        then: then && area.median ? { year: then.year, value: then.value } : null,
        // Percent moved since the earlier record, once there is one to compare with.
        change: before?.median && area.median ? Math.round((area.median / before.median - 1) * 100) : null,
        titles: titles(area.byTitle),
        sizes: sizes(mine),
        // Whole-plot asking prices, cheapest first. Counted the way Find land's
        // budget filter counts them, so the two pages always agree.
        prices: mine.filter((listing) => listing.askingPrice > 0).map((listing) => listing.askingPrice).sort((a, b) => a - b)
      };
    })
    .filter(Boolean)
    .sort((a, b) => (b.median || 0) - (a.median || 0));

  const fresh = listings.filter(isNew);
  const prices = areas.flatMap((area) => area.prices).sort((a, b) => a - b);
  return {
    today,
    syncedAt: syncedAt || null,
    total: listings.length,
    priced: prices.length,
    middlePrice: prices.length ? prices[Math.floor((prices.length - 1) / 2)] : null,
    newCount: fresh.length,
    // The newest plots, whether or not any arrived this week.
    newest: listings.slice(0, NEW_SHOWN).map((listing) => ({
      id: listing.id,
      title: listing.title,
      photo: realPhoto(listing.photos),
      area: listing.neighborhoodName,
      sizeSqm: listing.sizeSqm,
      askingPrice: listing.askingPrice,
      pricePerSqm: listing.pricePerSqm,
      listedAt: listing.listedAt,
      daysOld: Math.max(0, daysOld(listing))
    })),
    comparedWith: earlier?.day || null,
    areas
  };
}

function pick(photo) {
  return photo ? { src: photo.src, place: photo.place, more: [], standIn: true } : null;
}

function ownView(place, name) {
  const views = (place?.photos || []).filter((photo) => !photo.label).map((photo) => photo.url);
  return views.length ? { src: views[0], place: name, more: views.slice(1, 4), standIn: false } : null;
}

// Title documents, most common first. "Not stated" always goes last.
function titles(byTitle) {
  const stated = byTitle.filter((entry) => entry.label !== "Not stated");
  const top = stated.slice(0, 3);
  const other = stated.slice(3).reduce((sum, entry) => sum + entry.count, 0);
  const missing = byTitle.find((entry) => entry.label === "Not stated")?.count || 0;
  return [
    ...top,
    ...(other ? [{ label: "Other documents", count: other }] : []),
    ...(missing ? [{ label: "Not stated", count: missing, muted: true }] : [])
  ];
}

function sizes(listings) {
  const known = listings.map((listing) => listing.sizeSqm).filter((size) => size > 0);
  return SIZE_GROUPS.map((group, index) => ({
    label: group.label,
    hint: group.hint,
    count: known.filter((size) => size < group.to && size >= (SIZE_GROUPS[index - 1]?.to || 0)).length
  }));
}
