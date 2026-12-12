import crypto from "crypto";
import { FIELDS, listingsFromAirtable } from "./airtableListings.js";
import { addSeedNeighborhoods, getDb, getMeta, setMeta } from "./database.js";
import { recordMarketSnapshot } from "./marketSnapshots.js";
import { syncPlaces } from "./placeSync.js";
import { deleteObject, keyFromUrl, publicUrl, putObject, s3Config } from "./s3.js";

// Keeps the site's listings the same as the CW Airtable "Land" view. Airtable
// owns every fact; nothing here is edited on the site. Each run:
//   1. reads the view (only the columns in FIELDS),
//   2. writes the plots that are new or changed and removes the ones that left,
//   3. brings in area pictures and agents' photos (lib/placeSync.js),
//   4. copies photos not yet in our own storage, for as long as the time allows.
// A run that stops with photos still to copy is simply run again.

const STATUS_KEY = "airtable_sync";
const LOCK_KEY = "airtable_sync_lock";
const LOCK_MS = 90_000;
const PHOTO_BYTES = 12 * 1024 * 1024;
const COPIERS = 4;
const ROWS_PER_INSERT = 20;

const COLUMNS = [
  "id", "title", "neighborhood_id", "estate", "size_value", "size_unit", "size_sqm",
  "land_use", "asking_price", "title_document", "listing_status", "workflow_status",
  "description", "photos", "author", "created_at", "updated_at", "published_at",
  "source_id", "source_url", "address", "offer_type", "price_amount", "price_currency",
  "price_basis", "agent_name", "agent_phone", "listed_at", "snapshot", "custom", "deleted_at",
  "airtable_id", "photo_sources", "sync_hash"
];

export function airtableConfig() {
  const token = String(process.env.AIRTABLE_TOKEN || "").trim();
  const base = String(process.env.AIRTABLE_BASE_ID || "").trim();
  const table = String(process.env.AIRTABLE_TABLE_ID || "").trim();
  const view = String(process.env.AIRTABLE_VIEW_ID || "").trim();
  return token && base && table ? { token, base, table, view } : null;
}

// What the last run did, or null if there has never been one.
export async function getSyncStatus() {
  try {
    return JSON.parse((await getMeta(STATUS_KEY)) || "null");
  } catch {
    return null;
  }
}

// One run. `budgetMs` is how long it may spend in all; photo copying stops when it is used up.
export async function syncFromAirtable({ budgetMs = 45_000 } = {}) {
  const started = Date.now();
  const config = airtableConfig();
  if (!config) throw new Error("Airtable is not set up (AIRTABLE_TOKEN, AIRTABLE_BASE_ID, AIRTABLE_TABLE_ID, AIRTABLE_VIEW_ID)");

  const held = Number(await getMeta(LOCK_KEY)) || 0;
  if (started - held < LOCK_MS) return { ...((await getSyncStatus()) || {}), busy: true };
  await setMeta(LOCK_KEY, String(started));

  try {
    const records = await fetchRecords(config);
    const db = await getDb();
    await addSeedNeighborhoods();
    const areas = new Set((await db.all("SELECT id FROM neighborhoods")).map((row) => row.id));
    const { listings, skipped, attention } = listingsFromAirtable(records, areas);
    // An empty answer is far more likely a fault than every plot being withdrawn.
    if (!listings.length) throw new Error("Airtable returned no usable plots, so nothing was changed");
    // Likewise, no row marked Live more likely means the Status column changed than that nothing is for sale.
    if (!listings.some((listing) => listing.live)) throw new Error("No plot is marked Live in Airtable (the Status column), so nothing was changed");

    const existing = await db.all("SELECT id, airtable_id, photos, photo_sources, sync_hash FROM land_listings");
    keepWebAddresses(listings, existing);
    const before = new Map(existing.map((row) => [row.id, row]));
    const now = new Date().toISOString();
    const writes = [];
    const orphans = [];
    let added = 0;
    let changed = 0;

    for (const listing of listings) {
      const prev = before.get(listing.id);
      const sources = prev ? parseJson(prev.photo_sources, []) : [];
      const wanted = new Set(listing.photos.map((photo) => photo.id));
      const kept = listing.photos.map((photo) => sources.find((source) => source.id === photo.id)).filter(Boolean);
      const dropped = sources.filter((source) => !wanted.has(source.id));
      // Photos put on the plot before Airtable took over are no longer shown.
      const stale = prev ? parseJson(prev.photos, []).filter((url) => !sources.some((source) => source.url === url)) : [];
      orphans.push(...dropped.map((source) => source.url), ...stale);
      listing.sources = kept;
      const hash = hashOf(listing);
      if (prev && prev.sync_hash === hash && !dropped.length && !stale.length && kept.length === sources.length) continue;
      if (prev) changed += 1;
      else added += 1;
      writes.push(rowOf(listing, hash, now));
    }

    const current = new Set(listings.map((listing) => listing.id));
    const gone = existing.filter((row) => !current.has(row.id));
    for (const row of gone) orphans.push(...parseJson(row.photos, []), ...parseJson(row.photo_sources, []).map((source) => source.url));

    if (writes.length || gone.length) {
      await db.transaction(async (tx) => {
        for (let start = 0; start < gone.length; start += 200) {
          const ids = gone.slice(start, start + 200).map((row) => row.id);
          await tx.run(`DELETE FROM land_listings WHERE id IN (${ids.map(() => "?").join(", ")})`, ...ids);
        }
        const one = `(${COLUMNS.map(() => "?").join(", ")})`;
        const update = COLUMNS.filter((name) => name !== "id").map((name) => `${name} = excluded.${name}`).join(", ");
        for (let start = 0; start < writes.length; start += ROWS_PER_INSERT) {
          const chunk = writes.slice(start, start + ROWS_PER_INSERT);
          await tx.run(
            `INSERT INTO land_listings (${COLUMNS.join(", ")}) VALUES ${chunk.map(() => one).join(", ")}
             ON CONFLICT(id) DO UPDATE SET ${update}`,
            ...chunk.flat()
          );
        }
      });
    }
    await setMeta("airtable_synced_at", now);
    // Photos nothing points at any more. A failure only leaves an unused file behind.
    for (const url of new Set(orphans)) {
      const key = keyFromUrl(url);
      if (key) await deleteObject(key).catch(() => false);
    }

    // Today's prices, kept so the Briefing can show movement. Never fails a sync.
    await recordMarketSnapshot().catch(() => {});

    // Area pictures and agents' photos, in at most half the time. Never fails a sync.
    const places = await syncPlaces(config, started + budgetMs / 2).catch((error) => ({ error: error.message }));

    const photos = await copyPhotos(db, listings, started + budgetMs);
    const status = {
      at: now,
      tookMs: Date.now() - started,
      rows: records.length,
      shown: listings.filter((listing) => listing.live).length,
      notLive: listings.filter((listing) => !listing.live).length,
      added,
      changed,
      removed: gone.length,
      withPhotos: listings.filter((listing) => listing.live && listing.photos.length).length,
      skipped,
      attention,
      photos,
      places
    };
    await setMeta(STATUS_KEY, JSON.stringify(status));
    return status;
  } catch (error) {
    const last = (await getSyncStatus().catch(() => null)) || {};
    await setMeta(STATUS_KEY, JSON.stringify({ ...last, failedAt: new Date().toISOString(), error: error.message })).catch(() => {});
    throw error;
  } finally {
    await setMeta(LOCK_KEY, "0").catch(() => {});
  }
}

/* ---------- Airtable ---------- */

async function fetchRecords(config) {
  const records = [];
  let offset = "";
  do {
    const query = new URLSearchParams({ pageSize: "100" });
    if (config.view) query.set("view", config.view);
    if (offset) query.set("offset", offset);
    for (const field of FIELDS) query.append("fields[]", field);
    const body = await airtableGet(`https://api.airtable.com/v0/${config.base}/${config.table}?${query}`, config.token);
    records.push(...(body.records || []));
    offset = body.offset || "";
  } while (offset);
  return records;
}

async function airtableGet(url, token, attempt = 0) {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  // Airtable allows five requests a second and asks for a pause when that is passed.
  if (response.status === 429 && attempt < 3) {
    await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    return airtableGet(url, token, attempt + 1);
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(`Airtable refused the request (${response.status}${detail?.error?.type ? `, ${detail.error.type}` : ""})`);
  }
  return response.json();
}

/* ---------- Listings ---------- */

// A plot already on the site keeps its web address even if its title, and so
// its slug, has changed. New plots take their slug, with a number added if taken.
function keepWebAddresses(listings, existing) {
  const byRecord = new Map(existing.filter((row) => row.airtable_id).map((row) => [row.airtable_id, row.id]));
  const used = new Set();
  for (const listing of listings) {
    const held = byRecord.get(listing.airtableId);
    if (held && !used.has(held)) {
      listing.id = held;
      listing.settled = true;
      used.add(held);
    }
  }
  for (const listing of listings) {
    if (listing.settled) continue;
    let id = listing.id;
    for (let n = 2; used.has(id); n += 1) id = `${listing.id}-${n}`;
    listing.id = id;
    used.add(id);
  }
}

// Changes whenever anything a buyer could see changes, photos and their order included.
function hashOf(listing) {
  const { sources, settled, photos, ...facts } = listing;
  return crypto.createHash("sha1").update(JSON.stringify([facts, photos.map((photo) => photo.id)])).digest("hex");
}

function rowOf(listing, hash, now) {
  const size = Number(listing.sizeSqm) || 0;
  const amount = Number(listing.priceAmount) || 0;
  const listedAt = listing.listedAt ? `${listing.listedAt}T00:00:00.000Z` : now;
  // asking_price keeps a naira plot total where one is known without a conversion.
  const total = listing.priceCurrency !== "NGN" ? 0 : listing.priceBasis === "total" ? amount : listing.priceBasis === "per_sqm" ? Math.round(amount * size) : 0;
  return [
    listing.id, listing.title, listing.neighborhoodId, listing.estate || "", size, "sqm", size,
    listing.landUse || "", total, listing.titleDocument || "", "Available", listing.live ? "Published" : "Draft",
    listing.description || "", JSON.stringify(listing.sources.map((source) => source.url)), "Airtable", listedAt, now, listedAt,
    listing.sourceId || "", listing.sourceUrl || "", "", listing.offerType || "Sale",
    amount, listing.priceCurrency || "NGN", listing.priceBasis || "unknown",
    listing.agentName || "", listing.agentPhone || "", listing.listedAt || "", "airtable", "{}", null,
    listing.airtableId, JSON.stringify(listing.sources), hash
  ];
}

/* ---------- Photos ---------- */

// Copies photos that are on a plot in Airtable but not yet in our storage.
// Airtable's own links expire within hours, so the site never points at them.
async function copyPhotos(db, listings, deadline) {
  const total = listings.reduce((sum, listing) => sum + listing.photos.length, 0);
  const stored = () => listings.reduce((sum, listing) => sum + listing.sources.length, 0);
  const waiting = listings.filter((listing) => listing.photos.some((photo) => !listing.sources.some((source) => source.id === photo.id)));
  const result = { total, stored: stored(), copied: 0, failed: 0, pending: total - stored(), note: "" };
  if (!waiting.length) return result;
  if (!s3Config()) return { ...result, note: "Photo storage is not set up (S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY), so photos were not copied." };

  let next = 0;
  const worker = async () => {
    while (next < waiting.length && Date.now() < deadline) {
      const listing = waiting[next];
      next += 1;
      let got = 0;
      for (const photo of listing.photos) {
        if (listing.sources.some((source) => source.id === photo.id)) continue;
        if (Date.now() >= deadline) break;
        try {
          const url = await copyOne(listing, photo);
          listing.sources.push({ id: photo.id, url });
          got += 1;
        } catch (error) {
          result.failed += 1;
          result.note = `Some photos could not be copied (${error.message}).`;
        }
      }
      if (!got) continue;
      // Stored in the order Airtable shows them, cover first.
      listing.sources = listing.photos.map((photo) => listing.sources.find((source) => source.id === photo.id)).filter(Boolean);
      await db.run(
        "UPDATE land_listings SET photos = ?, photo_sources = ?, updated_at = ? WHERE id = ?",
        JSON.stringify(listing.sources.map((source) => source.url)), JSON.stringify(listing.sources), new Date().toISOString(), listing.id
      );
      result.copied += got;
    }
  };
  await Promise.all(Array.from({ length: COPIERS }, worker));
  result.stored = stored();
  result.pending = total - result.stored;
  return result;
}

async function copyOne(listing, photo) {
  const response = await fetch(photo.url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Airtable photo answered ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  if (!body.length || body.length > PHOTO_BYTES) throw new Error("a photo is empty or over 12 MB");
  const extension = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[photo.type] || "jpg";
  const key = `listings/airtable/${listing.airtableId}/${photo.id}.${extension}`;
  await putObject(key, body, photo.type);
  return publicUrl(key);
}

function parseJson(value, fallback) {
  try {
    const parsed = JSON.parse(value);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}
