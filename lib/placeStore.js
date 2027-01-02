import { cache } from "react";
import { getDb } from "./database.js";

// Reading the pictures and facts the Airtable sync keeps about places and
// agents (lib/placeSync.js). Everything here is optional: a page shows what
// there is and carries on without the rest.

// { byId: Map(id -> place), parts(areaId) }
// place: { id, name, areaId, kind: "area" | "part", facts, photos: [{ url, label }] }
export const getPlaces = cache(async () => {
  const rows = await (await getDb()).all("SELECT id, name, area_id, kind, facts, photos FROM places").catch(() => []);
  const byId = new Map(rows.map((row) => [row.id, {
    id: row.id,
    name: row.name,
    areaId: row.area_id,
    kind: row.kind,
    facts: parseJson(row.facts, {}),
    photos: parseJson(row.photos, []).filter((photo) => photo?.url).map((photo) => ({ url: photo.url, label: photo.label || "" }))
  }]));
  return {
    byId,
    area: (areaId) => (byId.get(areaId)?.kind === "area" ? byId.get(areaId) : null),
    parts: (areaId) => [...byId.values()].filter((place) => place.kind === "part" && place.areaId === areaId)
  };
});

// The picture to stand in for a plot that has none of its own: its part of the
// area if that has one (Old Ikoyi), else the area (Ikoyi). Views only, never a
// school or hospital. { name, photos: [url] } or null.
export function viewsFor(listing, places, limit = 5) {
  const views = (place) => (place ? place.photos.filter((photo) => !photo.label).map((photo) => photo.url) : []);
  const part = listing.estate ? places.byId.get(slugify(listing.estate)) : null;
  if (part?.areaId === listing.neighborhoodId && views(part).length) return { name: part.name, photos: views(part).slice(0, limit) };
  const area = places.area(listing.neighborhoodId);
  return views(area).length ? { name: listing.neighborhoodName || area.name, photos: views(area).slice(0, limit) } : null;
}

// The agent on a listing, matched by phone number and then by name.
// { name, role, photo, email } or null.
export async function getAgentFor(listing) {
  const digits = (value) => String(value || "").replace(/\D/g, "").slice(-10);
  const phone = digits(listing.agentPhone);
  const name = String(listing.agentName || "").trim().toLowerCase();
  if (!phone && !name) return null;
  const rows = await (await getDb()).all("SELECT name, role, phone, photo, email FROM agents").catch(() => []);
  const row = rows.find((item) => phone && digits(item.phone) === phone) || rows.find((item) => name && item.name.trim().toLowerCase() === name);
  return row ? { name: row.name, role: row.role, photo: row.photo || "", email: row.email || "" } : null;
}

function slugify(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function parseJson(value, fallback) {
  try {
    return JSON.parse(value) ?? fallback;
  } catch {
    return fallback;
  }
}
