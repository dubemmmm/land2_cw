import { cache } from "react";
import { getDb } from "./database.js";

// Reading the pictures and facts the Airtable sync keeps about places and
// agents (lib/placeSync.js). Everything here is optional: a page shows what
// there is and carries on without the rest.

// { byId: Map(id -> place), parts(areaId) }
// place: { id, name, areaId, kind: "area" | "part", facts, photos: [{ url, label }], featured, featuredOrder }
export const getPlaces = cache(async () => {
  const rows = await (await getDb()).all("SELECT id, name, area_id, kind, facts, photos, featured, featured_order FROM places").catch(() => []);
  const byId = new Map(rows.map((row) => [row.id, {
    id: row.id,
    name: row.name,
    areaId: row.area_id,
    kind: row.kind,
    facts: parseJson(row.facts, {}),
    photos: parseJson(row.photos, []).filter((photo) => photo?.url).map((photo) => ({ url: photo.url, label: photo.label || "" })),
    featured: Number(row.featured) === 1,
    featuredOrder: Number(row.featured_order) || 0
  }]));
  return {
    byId,
    area: (areaId) => (byId.get(areaId)?.kind === "area" ? byId.get(areaId) : null),
    // The places CW has ticked as featured in Airtable, in the order given there.
    featured: () => [...byId.values()].filter((place) => place.featured).sort((a, b) => (a.featuredOrder || 999) - (b.featuredOrder || 999) || a.name.localeCompare(b.name)),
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

// The agent on a listing, matched by phone number and then by name. Names are
// compared loosely, because a plot may say "Rose" or "Mrs Rose Eze" where the
// agents list says "Rose Eze": titles, case, accents and extra spaces are
// ignored, and a shorter name matches when all of its words are in the longer
// one. A name that fits two agents matches neither.
// { name, role, photo, email } or null.
export async function getAgentFor(listing) {
  const digits = (value) => String(value || "").replace(/\D/g, "").slice(-10);
  const words = (value) => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z\s-]/g, " ").split(/[\s-]+/).filter((word) => word && !TITLES.has(word));
  const phone = digits(listing.agentPhone);
  const name = words(listing.agentName);
  if (phone.length < 7 && !name.length) return null;
  const rows = await (await getDb()).all("SELECT name, role, phone, photo, email FROM agents").catch(() => []);
  const byPhone = phone.length >= 7 ? rows.filter((item) => digits(item.phone) === phone) : [];
  const within = (few, many) => few.length > 0 && few.every((word) => many.includes(word));
  const byName = name.length ? rows.filter((item) => within(name, words(item.name)) || within(words(item.name), name)) : [];
  const exact = byName.filter((item) => words(item.name).join(" ") === name.join(" "));
  // The phone number settles it; when two agents share a line, the name chooses between them.
  const row =
    (byPhone.length === 1 ? byPhone[0] : byPhone.find((item) => byName.includes(item))) ||
    (exact.length === 1 ? exact[0] : byName.length === 1 ? byName[0] : null);
  return row ? { name: row.name, role: row.role, photo: row.photo || "", email: row.email || "" } : null;
}

const TITLES = new Set(["mr", "mrs", "ms", "miss", "dr", "engr", "chief", "pastor", "alhaji", "alhaja"]);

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
