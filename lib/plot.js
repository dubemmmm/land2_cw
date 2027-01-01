// Pure geometry and formatting helpers for the drawings. Safe on server and client.

import { formatNaira } from "./money.js";

export { formatNaira };

// The conventional Lagos residential plot: 18 m frontage by 36 m depth.
export const STANDARD_PLOT = { frontage: 18, depth: 36, sqm: 648 };

// Listings store an SVG data-URI when no real photo was uploaded.
export function isPlaceholderPhoto(src) {
  const value = String(src || "");
  return !value || (value.startsWith("data:image/svg+xml") && /placeholder/i.test(value));
}

// The Airtable thumbnail: a designed card with the title and price printed on
// it, much the same for every plot. The sync stores it under a "thumb-" file
// name (lib/airtableListings.js), so it can be kept among a plot's pictures
// without ever being taken for a photo of the plot.
export function isThumbnail(src) {
  return String(src || "").split("/").pop().startsWith("thumb-");
}

// The first picture that is a photo of the plot itself.
export function realPhoto(photos) {
  return (photos || []).find((src) => !isPlaceholderPhoto(src) && !isThumbnail(src)) || null;
}

// Actual plot dimensions are not recorded, so the outline is indicative:
// a 1:2 rectangle with the recorded area. Only the area is to scale.
export function plotOutline(sqm) {
  const area = Math.max(0, Number(sqm) || 0);
  const frontage = Math.sqrt(area / 2);
  return { frontage, depth: frontage * 2, sqm: area };
}

export function formatSqm(value) {
  return new Intl.NumberFormat("en-US").format(Math.round(Number(value) || 0));
}

// A listing's price as the seller quoted it: "$2,000 per m²", "₦150,000 per m² a year".
export function quotedPrice(listing) {
  const amount = Number(listing.priceAmount) || 0;
  if (!amount) return "";
  const money = `${listing.priceCurrency === "USD" ? "$" : "₦"}${new Intl.NumberFormat("en-US").format(amount)}`;
  const unit = { per_sqm: " per m²", lease: " a year", lease_per_sqm: " per m² a year" }[listing.priceBasis] || "";
  return `${money}${unit}`;
}

// The headline price for a listing, and what that figure is.
// { value: "₦2.9B", label: "Asking" } — value is "" when there is no price to show.
// `money` writes a naira amount; pass the visitor's formatter to honour their currency.
export function headlinePrice(listing, money = formatNaira) {
  if (listing.priceCurrency === "USD" && !listing.converted) return { value: quotedPrice(listing), label: "Asking" };
  if (listing.priceBasis === "lease") return { value: `${money(listing.quotedNaira)} a year`, label: "Rent" };
  if (listing.priceBasis === "lease_per_sqm") return { value: `${money(listing.quotedNaira)}/m² a year`, label: "Rent" };
  if (listing.priceBasis === "unknown") return { value: listing.quotedNaira ? money(listing.quotedNaira) : "", label: "Quoted" };
  if (listing.askingPrice) return { value: money(listing.askingPrice), label: "Asking" };
  if (listing.pricePerSqm) return { value: `${money(listing.pricePerSqm)}/m²`, label: "Asking" };
  return { value: "", label: "Asking" };
}


// Cartogram: one square per location, area proportional to price per m²,
// placed by its coordinates, then nudged apart until nothing overlaps.
export function layoutCartogram(items, { width = 250, height = 170, maxSide = 150, gap = 30 } = {}) {
  const priced = items.filter((item) => Number(item.priceValue) > 0);
  if (!priced.length) return { squares: [], width, height };
  const maxPrice = Math.max(...priced.map((item) => item.priceValue));
  const lats = priced.map((item) => item.lat).filter(Number.isFinite);
  const lngs = priced.map((item) => item.lng).filter(Number.isFinite);
  const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  const [minLng, maxLng] = [Math.min(...lngs), Math.max(...lngs)];

  const squares = priced.map((item, index) => {
    const side = Math.sqrt(item.priceValue / maxPrice) * maxSide;
    const hasPoint = Number.isFinite(item.lat) && Number.isFinite(item.lng);
    const fx = hasPoint && maxLng > minLng ? (item.lng - minLng) / (maxLng - minLng) : (index % 3) / 2;
    const fy = hasPoint && maxLat > minLat ? (maxLat - item.lat) / (maxLat - minLat) : Math.floor(index / 3) / 2;
    return { ...item, side, cx: fx * width, cy: fy * height };
  });

  for (let pass = 0; pass < 400; pass += 1) {
    let moved = false;
    for (let i = 0; i < squares.length; i += 1) {
      for (let j = i + 1; j < squares.length; j += 1) {
        const a = squares[i];
        const b = squares[j];
        const reach = (a.side + b.side) / 2 + gap;
        const dx = b.cx - a.cx;
        const dy = b.cy - a.cy;
        const overlapX = reach - Math.abs(dx);
        const overlapY = reach - Math.abs(dy);
        if (overlapX <= 0 || overlapY <= 0) continue;
        moved = true;
        if (overlapX < overlapY) {
          const push = (overlapX / 2) * (dx >= 0 ? 1 : -1);
          a.cx -= push;
          b.cx += push;
        } else {
          const push = (overlapY / 2) * (dy >= 0 ? 1 : -1);
          a.cy -= push;
          b.cy += push;
        }
      }
    }
    if (!moved) break;
  }

  const pad = 26;
  const left = Math.min(...squares.map((s) => s.cx - s.side / 2)) - pad;
  const top = Math.min(...squares.map((s) => s.cy - s.side / 2)) - pad;
  const right = Math.max(...squares.map((s) => s.cx + s.side / 2)) + pad;
  const bottom = Math.max(...squares.map((s) => s.cy + s.side / 2)) + pad;
  return {
    width: Math.round(right - left),
    height: Math.round(bottom - top),
    squares: squares.map((s) => ({
      ...s,
      x: round(s.cx - s.side / 2 - left),
      y: round(s.cy - s.side / 2 - top),
      side: round(s.side)
    }))
  };
}

function round(value) {
  return Math.round(value * 10) / 10;
}

// Where an area's price per m² comes from, for a table cell or readout.
// market: a profile from lib/landBible.js getLandMarketProfile().
export function priceBasisLabel(market) {
  if (market?.priceSource === "asking") return `${market.asking.pricedCount} asking prices${market.asking.recentOnly ? `, last ${market.asking.priceWindowMonths} months` : ""}`;
  return market?.priceValue ? `${market.sourcePriceYear || 2023} figure, estimated forward` : "—";
}
