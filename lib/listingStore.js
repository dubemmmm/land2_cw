import { getDb } from "./database.js";
import { getUsdNgnRate } from "./fx.js";

// Reading the listings. They are written only by the Airtable sync
// (lib/airtableSync.js): Airtable owns every fact, so nothing here edits one.
//
// price_basis is how the seller quoted the price: "total", "per_sqm", "lease",
// "lease_per_sqm", or "unknown" for an amount whose basis could not be settled.
// Only "total" and "per_sqm" are sale prices that can be compared.
const SUMMARY_LENGTH = 280;

const COLUMNS = `land_listings.id, title, neighborhood_id, estate, size_value, size_unit, size_sqm,
             land_use, asking_price, title_document, listing_status, workflow_status, photos,
             author, land_listings.created_at, land_listings.updated_at, published_at,
             source_id, source_url, offer_type, price_amount, price_currency,
             price_basis, agent_name, agent_phone, listed_at`;

// options.summary shortens each description, for pages that list many plots.
// options.withReference keeps CW's own reference (CWL3027), which is for staff:
// without it the reference never reaches a page, so it cannot reach a buyer.
export async function getLandListings(options = {}) {
  const fx = await getUsdNgnRate();
  const where = ["land_listings.workflow_status = 'Published'", "land_listings.deleted_at IS NULL"];
  const description = options.summary ? `substr(land_listings.description, 1, ${SUMMARY_LENGTH + 1}) AS description` : "land_listings.description";
  const rows = await (await getDb()).all(`
      SELECT ${COLUMNS}, ${description}, neighborhoods.name AS neighborhood_name
      FROM land_listings
      JOIN neighborhoods ON neighborhoods.id = land_listings.neighborhood_id
      WHERE ${where.join(" AND ")}
      ORDER BY COALESCE(NULLIF(listed_at, ''), land_listings.created_at) DESC, land_listings.id
    `);
  return rows.map((row) => toListing(row, fx, options.summary, options.withReference));
}

export async function getLandListing(id) {
  const row = await (await getDb()).get(`
      SELECT ${COLUMNS}, land_listings.description, neighborhoods.name AS neighborhood_name
      FROM land_listings
      JOIN neighborhoods ON neighborhoods.id = land_listings.neighborhood_id
      WHERE land_listings.id = ? AND land_listings.workflow_status = 'Published' AND land_listings.deleted_at IS NULL
    `, id);
  return row ? toListing(row, await getUsdNgnRate()) : null;
}

function toListing(row, fx, summary = false, withReference = false) {
  const sizeSqm = Number(row.size_sqm) || 0;
  const description = String(row.description || "");
  return {
    id: row.id,
    title: row.title,
    neighborhoodId: row.neighborhood_id,
    neighborhoodName: row.neighborhood_name,
    estate: row.estate,
    sizeValue: Number(row.size_value) || 0,
    sizeUnit: row.size_unit || "sqm",
    sizeSqm,
    landUse: row.land_use,
    offerType: row.offer_type || "Sale",
    ...priceFields(row, sizeSqm, fx),
    titleDocument: row.title_document,
    listingStatus: row.listing_status,
    workflowStatus: row.workflow_status,
    description: summary && description.length > SUMMARY_LENGTH ? `${description.slice(0, SUMMARY_LENGTH).trimEnd()}…` : description,
    photos: normalizePhotos(parseJson(row.photos, [])),
    agentName: row.agent_name || "",
    agentPhone: row.agent_phone || "",
    sourceId: withReference ? row.source_id || "" : "",
    sourceUrl: row.source_url || "",
    listedAt: row.listed_at || String(row.created_at || "").slice(0, 10),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at
  };
}

// Every listing ends up with the same two naira figures, however it was quoted:
// askingPrice for the whole plot and pricePerSqm. Either is 0 when it cannot be
// worked out (no plot size, a lease, an unsettled basis, or dollars with no rate).
function priceFields(row, sizeSqm, fx) {
  const priceBasis = row.price_basis || "total";
  const priceCurrency = row.price_currency === "USD" ? "USD" : "NGN";
  const priceAmount = Number(row.price_amount) || Number(row.asking_price) || 0;
  const rate = priceCurrency === "USD" ? Number(fx?.rate) || 0 : 1;
  const naira = priceAmount * rate;
  let askingPrice = 0;
  let pricePerSqm = 0;
  if (priceBasis === "total") {
    askingPrice = naira;
    pricePerSqm = sizeSqm ? naira / sizeSqm : 0;
  } else if (priceBasis === "per_sqm") {
    pricePerSqm = naira;
    askingPrice = naira * sizeSqm;
  }
  const converted = priceCurrency === "USD" && rate > 0;
  return {
    askingPrice: Math.round(askingPrice),
    pricePerSqm: Math.round(pricePerSqm),
    priceAmount,
    priceCurrency,
    priceBasis,
    // The lease or unsettled amount in naira, for display only.
    quotedNaira: Math.round(naira),
    converted,
    fxRate: converted ? rate : null,
    fxAsOf: converted ? fx.asOf || null : null
  };
}

function normalizePhotos(value) {
  if (!Array.isArray(value)) return [];
  return value.map((photo) => String(typeof photo === "string" ? photo : photo?.url || "").trim()).filter(Boolean);
}

function parseJson(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}
