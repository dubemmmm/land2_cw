// Turns rows of the CW Airtable "Land" view into the listings the site shows.
// Pure: no network and no database, so the rules can be checked on their own.
//
// Only the columns in FIELDS are ever asked for. Address, Contact, Pinpoint and
// the other internal columns are not fetched, so they cannot reach a buyer.

export const FIELDS = [
  "Property Title", "Property ID", "Property Type", "Name (from Listing Status)",
  "Main Neighbourhood Label", "Main Neighbourhood Label copy",
  "New Price", "Land Size", "Overview", "Property Link", "Property Slug",
  "Name (from Agents)", "Phone Number (from Agents)", "Created Time",
  "Thumbnail Image", "Image 1", "Image 2", "Image 3", "Image 4", "Image 5", "Image 6", "Image 7",
  "Amenity 1", "Amenity 2", "Amenity 3", "Amenity 4", "Amenity 5",
  "Amenity 6", "Amenity 7", "Amenity 8", "Amenity 9", "Amenity 10"
];

// Image 1 to 7 are photographs of the plot, and the first of them is the cover.
// The Thumbnail Image is a designed card (a stock background with the title and
// price printed on it), much the same for every plot. It is kept as the last of
// a plot's pictures and never as its cover: its id starts with THUMB, which
// becomes its file name, and lib/plot.js isThumbnail() tells it apart by that.
// A row with no photographs is shown as its area from above (lib/aerial.js).
const PHOTO_FIELDS = ["Image 1", "Image 2", "Image 3", "Image 4", "Image 5", "Image 6", "Image 7"];
const THUMBNAIL_FIELDS = ["Thumbnail Image"];
const THUMB = "thumb-";
// Whether a picture from photosOf() is a photograph of the plot.
export const isOwnPhoto = (photo) => !String(photo?.id || "").startsWith(THUMB);
const AMENITY_FIELDS = Array.from({ length: 10 }, (_, index) => `Amenity ${index + 1}`);
export const MAX_PHOTOS = 12;

// Below this, a naira amount cannot be the price of a whole plot in these areas
// unless the listing says so; above it, it cannot be a per-sqm rate.
const RATE_CEILING = 20_000_000;
const USD_RATE_CEILING = 50_000;

// Airtable neighbourhood -> [our location id, estate name kept on the listing].
// A sub-neighbourhood not listed here is filed under its main neighbourhood.
const AREAS = {
  "ikoyi": ["ikoyi", ""],
  "old ikoyi": ["ikoyi", "Old Ikoyi"],
  "osborne foreshore": ["ikoyi", "Osborne Foreshore"],
  "banana island": ["banana-island", ""],
  "victoria island": ["victoria-island", ""],
  "eko atlantic": ["eko-atlantic", ""],
  "oniru": ["oniru", ""],
  "lekki phase 1": ["lekki-phase-1", ""],
  "lekki": ["lekki", ""],
  "ajah": ["ajah", ""],
  // Filed under Lekki in Airtable, but a different market: far out and far cheaper.
  "ibeju lekki": ["ibeju-lekki", ""]
};

// Places the site has no area page for.
const OUTSIDE = /\bepe\b|ikeja/i;

// Used only when both neighbourhood cells are blank. Order matters.
const AREA_HINTS = [
  [OUTSIDE, null],
  [/ibeju/i, ["ibeju-lekki", ""]],
  [/banana\s+island/i, ["banana-island", ""]],
  [/eko\s+atlantic/i, ["eko-atlantic", ""]],
  [/old\s+ikoyi/i, ["ikoyi", "Old Ikoyi"]],
  [/osborne/i, ["ikoyi", "Osborne Foreshore"]],
  [/ikoyi/i, ["ikoyi", ""]],
  [/oniru/i, ["oniru", ""]],
  [/victoria\s+island|\bV\.?\s?I\b/i, ["victoria-island", ""]],
  [/lekki\s+(phase|ph)\s*(1|one|i)\b/i, ["lekki-phase-1", ""]],
  [/ajah/i, ["ajah", ""]],
  [/lekki|ikate|chevron|vgc/i, ["lekki", ""]]
];

const LAND_USES = {
  "mixed-use land": "Mixed-use",
  "residential land": "Residential",
  "commercial land": "Commercial",
  "industrial land": "Industrial"
};

const TITLE_DOCUMENTS = [
  ["C of O", /c\s*of\s*o\b|c\.\s?of\s?o|certificate\s+of\s+occupancy/i],
  ["Governor's Consent", /governor[’']?s?\s+consent/i],
  ["Deed of Assignment", /deed\s+of\s+assignment/i],
  ["Gazette", /gazette/i],
  ["Registered Survey", /registered\s+survey|survey\s+plan/i]
];

// records: Airtable records ({ id, fields }). knownAreas: ids of the locations the site has.
// Returns { listings, skipped: [{ ref, title, reason }], attention: [{ ref, title, reasons }] }.
export function listingsFromAirtable(records, knownAreas = null) {
  const skipped = [];
  const seenIds = new Set();
  const seenContent = new Set();
  const listings = [];

  // Oldest first, so a plot keeps its web address when newer rows are added.
  const ordered = [...records].sort((a, b) => String(a.fields["Created Time"] || "").localeCompare(String(b.fields["Created Time"] || "")) || a.id.localeCompare(b.id));

  for (const record of ordered) {
    const row = record.fields || {};
    const title = clean(row["Property Title"]);
    const ref = clean(row["Property ID"]);
    const skip = (reason) => skipped.push({ ref, title, reason });
    if (!title) { skip("No title"); continue; }
    const type = clean(row["Property Type"]);
    if (/terrace|duplex|apartment|house|maisonette|penthouse|bungalow|detached/i.test(type)) { skip(`Not land (${type})`); continue; }

    const area = resolveArea(row, title);
    if (!area || (knownAreas && !knownAreas.has(area[0]))) {
      const named = [first(row["Main Neighbourhood Label"]), first(row["Main Neighbourhood Label copy"])].filter(Boolean).join(", ");
      skip(named ? `In an area the site does not cover (${named})` : OUTSIDE.test(title) ? "In an area the site does not cover, going by the title" : "No neighbourhood set");
      continue;
    }

    const agentName = first(row["Name (from Agents)"]);
    const contentKey = [title, row["New Price"], row["Land Size"], agentName].map(clean).join("|").toLowerCase();
    if (seenContent.has(contentKey)) { skip("Exact copy of another row"); continue; }
    seenContent.add(contentKey);

    const overview = String(row.Overview || "").trim();
    const titleSize = parseSize((title.match(SIZE_IN_TITLE) || []).join(" "));
    const cellSize = parseSize(row["Land Size"]);
    // Where the two disagree fivefold or more, the Land Size cell has a slipped
    // digit or decimal point ("1.7 sqm", "1099973 sqm") and the title is right.
    const slipped = titleSize && cellSize && Math.max(titleSize, cellSize) / Math.min(titleSize, cellSize) >= 5;
    const price = parsePrice(row["New Price"]);
    const statuses = (Array.isArray(row["Name (from Listing Status)"]) ? row["Name (from Listing Status)"] : []).join(" ");
    const offerType = price.marker.includes("year") || /lease/i.test(statuses) || /\blease\b/i.test(title)
      ? "Lease"
      : /joint\s+venture/i.test(type) || /joint\s+venture|\bJV\b/.test(title) ? "Joint venture" : "Sale";
    const papers = `${overview} ${AMENITY_FIELDS.map((name) => clean(row[name])).join(" ")}`;

    listings.push({
      id: uniqueId(row, title, ref, seenIds),
      airtableId: record.id,
      sourceId: ref,
      title,
      neighborhoodId: area[0],
      estate: area[1],
      sizeSqm: Math.round(slipped ? titleSize : cellSize || titleSize),
      sizeNote: slipped ? `Land Size says ${shortNumber(cellSize)} m² but the title says ${shortNumber(titleSize)} m²` : "",
      landUse: LAND_USES[type.toLowerCase()] || "",
      offerType,
      priceAmount: price.amount,
      priceCurrency: price.currency,
      priceBasis: null,
      priceMarker: price.marker,
      saysPerSqm: /per\s*sq\.?\s*m|\/\s*sq\.?\s*m|per\s+square\s+met/i.test(overview),
      titleDocument: (TITLE_DOCUMENTS.find(([, pattern]) => pattern.test(papers)) || [""])[0],
      agentName,
      agentPhone: first(row["Phone Number (from Agents)"]),
      sourceUrl: clean(row["Property Link"]) ? `https://${clean(row["Property Link"]).replace(/^https?:\/\//, "")}` : "",
      listedAt: String(row["Created Time"] || "").slice(0, 10),
      description: withoutContacts(overview),
      photos: photosOf(row)
    });
  }

  // Pass 1: every rule that does not need to know what the area usually costs.
  for (const listing of listings) classify(listing, null);
  // Pass 2: the leftovers, judged against the area's provisional median rate.
  const provisional = medianRates(listings);
  for (const listing of listings) if (!listing.priceBasis) classify(listing, provisional);

  const attention = [];
  for (const listing of listings) {
    const reasons = [];
    if (!listing.priceAmount) reasons.push("No price");
    else if (listing.priceBasis === "unknown") reasons.push("Cannot tell whether the price is for the whole plot or per m²");
    if (!listing.sizeSqm) reasons.push("No single land size");
    if (listing.sizeNote) reasons.push(listing.sizeNote);
    if (!listing.photos.some(isOwnPhoto)) reasons.push("No photo of the plot");
    if (reasons.length) attention.push({ ref: listing.sourceId, title: listing.title, reasons });
  }

  return {
    listings: listings.map(({ priceMarker, saysPerSqm, sizeNote, ...listing }) => listing),
    skipped,
    attention
  };
}

function classify(listing, areaMedians) {
  const { priceAmount: amount, priceCurrency: currency, priceMarker: marker, sizeSqm } = listing;
  const set = (basis) => { listing.priceBasis = basis; };
  if (!amount) return set("unknown");
  if (marker === "sqm-year") return set("lease_per_sqm");
  if (marker === "year") return set("lease");
  if (listing.offerType === "Lease") return set(marker === "sqm" || amount < RATE_CEILING / 10 ? "lease_per_sqm" : "lease");
  if (marker === "sqm") return set("per_sqm");
  if (currency === "USD") return set(amount < USD_RATE_CEILING ? "per_sqm" : "total");
  if (amount >= RATE_CEILING) return set("total");
  if (listing.saysPerSqm) return set("per_sqm");
  if (!areaMedians) return null;
  if (!sizeSqm) return set("unknown");
  const typical = areaMedians[listing.neighborhoodId] || areaMedians.all;
  if (!typical) return set("unknown");
  if (amount / sizeSqm >= typical * 0.1) return set("total");
  // Too low for a whole plot. It is a rate only if it also looks like one for this area.
  return set(amount <= typical * 5 ? "per_sqm" : "unknown");
}

function medianRates(items) {
  const byArea = { all: [] };
  for (const listing of items) {
    if (listing.offerType !== "Sale" || listing.priceCurrency !== "NGN") continue;
    const rate = listing.priceBasis === "per_sqm"
      ? listing.priceAmount
      : listing.priceBasis === "total" && listing.sizeSqm ? listing.priceAmount / listing.sizeSqm : 0;
    if (!rate) continue;
    (byArea[listing.neighborhoodId] ||= []).push(rate);
    byArea.all.push(rate);
  }
  return Object.fromEntries(Object.entries(byArea).map(([area, rates]) => [area, median(rates)]));
}

function resolveArea(row, title) {
  const main = first(row["Main Neighbourhood Label"]);
  const sub = first(row["Main Neighbourhood Label copy"]);
  if (OUTSIDE.test(sub) || OUTSIDE.test(main)) return null;
  if (AREAS[sub.toLowerCase()]) return AREAS[sub.toLowerCase()];
  if (AREAS[main.toLowerCase()]) return [AREAS[main.toLowerCase()][0], sub];
  if (main || sub) return null;
  for (const [pattern, area] of AREA_HINTS) if (pattern.test(title)) return area;
  return null;
}

function parsePrice(cell) {
  const text = clean(cell);
  const amount = Number((text.match(/\d[\d,]*(\.\d+)?/) || ["0"])[0].replace(/,/g, "")) || 0;
  const perSqm = /\/\s*sq\.?\s*m/i.test(text);
  const perYear = /\/\s*year/i.test(text);
  return {
    amount,
    currency: text.includes("$") ? "USD" : "NGN",
    marker: perSqm && perYear ? "sqm-year" : perYear ? "year" : perSqm ? "sqm" : ""
  };
}

// A size written in a title: a number with its unit.
const SIZE_IN_TITLE = /\d[\d,]*(?:\.\d+)?[\s-]*(?:sq\.?\s*m|m²|hectares?|ha\b|acres?)/gi;
const SQM_PER = { h: 10_000, a: 4046.8564224 };

// One size only, in m². Hectares and acres are converted; a bare number is m².
// A cell listing several plots ("500 sqm, 600 sqm") has no single size.
function parseSize(cell) {
  const sizes = [];
  for (const [, digits, unit] of clean(cell).matchAll(/(\d[\d,]*(?:\.\d+)?)[\s-]*(hectares?|ha\b|acres?)?/gi)) {
    const amount = Number(digits.replace(/,/g, ""));
    sizes.push(unit ? amount * SQM_PER[unit[0].toLowerCase()] : amount);
  }
  const distinct = [...new Set(sizes)].filter((n) => n > 0);
  return distinct.length === 1 ? distinct[0] : 0;
}

function shortNumber(value) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
}

// The pictures on a row, cover first and the thumbnail card last:
// [{ id, url, type }]. The url is Airtable's and stops working after a couple
// of hours, so it is only good for copying now.
function photosOf(row) {
  const own = attachments(row, PHOTO_FIELDS);
  const taken = new Set(own.map((photo) => photo.id));
  const cards = attachments(row, THUMBNAIL_FIELDS).filter((photo) => !taken.has(photo.id)).map((photo) => ({ ...photo, id: `${THUMB}${photo.id}` }));
  return [...own.slice(0, MAX_PHOTOS - cards.length), ...cards].slice(0, MAX_PHOTOS);
}

function attachments(row, fields) {
  const seen = new Set();
  const photos = [];
  for (const name of fields) {
    for (const file of Array.isArray(row[name]) ? row[name] : []) {
      if (!file?.id || !file.url || seen.has(file.id) || !/^image\/(jpeg|png|webp)$/.test(file.type || "")) continue;
      seen.add(file.id);
      photos.push({ id: file.id, url: file.url, type: file.type });
    }
  }
  return photos;
}

// Phone numbers and email addresses typed into an overview are taken out:
// buyers are given the agent's number and nothing else.
export function withoutContacts(text) {
  return String(text || "")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "")
    .replace(/(?:\+?234|\b0)[\s().-]*[789][\s().-]*[01](?:[\s().-]*\d){8}\b/g, "")
    // The same numbers written without the leading 0.
    .replace(/\b[789][01]\d{8}\b/g, "")
    .replace(/[ \t]+([.,;:])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function uniqueId(row, title, ref, seenIds) {
  const base = slugify(clean(row["Property Slug"]) || `${title}-${ref}`);
  let id = base;
  for (let n = 2; seenIds.has(id); n += 1) id = `${base}-${n}`;
  seenIds.add(id);
  return id;
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function first(value) {
  return clean(Array.isArray(value) ? value[0] : value);
}

function clean(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function slugify(value) {
  return String(value || "listing").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 96) || "listing";
}
