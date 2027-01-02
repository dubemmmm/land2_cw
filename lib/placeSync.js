import { getDb } from "./database.js";
import { deleteObject, keyFromUrl, publicUrl, putObject, s3Config } from "./s3.js";

// Brings in what the CW Airtable base knows about places and people, beside the
// plots themselves: pictures and facts from "Neigborhoods" and "Sub
// Neighborhoods", and each agent's photo from "Agents". Runs inside the listing
// sync (lib/airtableSync.js). Like the plots' photos, every picture is copied
// to our own storage, because Airtable's links stop working within hours.

// Airtable table ids; they stay the same when a table is renamed.
const TABLES = {
  neighborhoods: "tblo8NWJuHbjtgVzf",
  subNeighborhoods: "tblSkBd5YBp3LcswO",
  agents: "tblyYzUknKjA5LeVm"
};

const OWN_TABLES = [
  `CREATE TABLE IF NOT EXISTS places (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, area_id TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT 'part',
  facts TEXT NOT NULL DEFAULT '{}', photos TEXT NOT NULL DEFAULT '[]', featured INTEGER NOT NULL DEFAULT 0,
  featured_order INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
  photo TEXT NOT NULL DEFAULT '', photo_id TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL
)`
];

// A name in Airtable -> the site's own location id, for the places that are locations here.
const AREA_IDS = {
  "ikoyi": "ikoyi",
  "banana island": "banana-island",
  "victoria island": "victoria-island",
  "eko atlantic": "eko-atlantic",
  "oniru": "oniru",
  "lekki phase 1": "lekki-phase-1",
  "lekki": "lekki",
  "ajah": "ajah",
  "ibeju lekki": "ibeju-lekki"
};

// Views of the place first, then its landmark, school and hospital.
const VIEW_FIELDS = ["Thumbnail", "Thumbnail Image", "Image 1", "Image 2", "Image 3", "Image 4", "Image 5"];
const NAMED_FIELDS = [["Landmark Image", "Landmark"], ["School Image", "School"], ["Hospital Image", "Hospital"]];
const MAX_PHOTOS = 9;
// A picture over this is stored as Airtable's 900-pixel copy, which is all a page needs.
const FULL_SIZE_BYTES = 1_500_000;
const PHOTO_BYTES = 12 * 1024 * 1024;
const COPIERS = 4;

// One run. Photo copying stops at `deadline`; whatever is left is copied next time.
// Returns { places, agents, photos: { total, stored, copied, failed, pending } }.
export async function syncPlaces(config, deadline) {
  const [neighborhoods, subs, agents] = await Promise.all([
    fetchTable(config, TABLES.neighborhoods),
    fetchTable(config, TABLES.subNeighborhoods),
    fetchTable(config, TABLES.agents)
  ]);
  const db = await getDb();
  // On a database set up before these tables were added, this is where they appear.
  for (const table of OWN_TABLES) await db.exec(table);
  const now = new Date().toISOString();
  const result = { places: 0, agents: 0, photos: { total: 0, stored: 0, copied: 0, failed: 0, pending: 0 } };
  const orphans = [];

  /* Places */
  const places = placesFrom(neighborhoods, subs);
  const held = new Map((await db.all("SELECT id, photos FROM places")).map((row) => [row.id, parseJson(row.photos, [])]));
  for (const place of places) {
    const before = held.get(place.id) || [];
    // A picture already copied keeps its address.
    for (const photo of place.photos) photo.url = before.find((item) => item.id === photo.id)?.url || "";
    orphans.push(...before.filter((item) => !place.photos.some((photo) => photo.id === item.id)).map((item) => item.url));
    await savePlace(db, place, now);
  }
  const current = new Set(places.map((place) => place.id));
  for (const [id, photos] of held) {
    if (current.has(id)) continue;
    orphans.push(...photos.map((photo) => photo.url));
    await db.run("DELETE FROM places WHERE id = ?", id);
  }
  result.places = places.length;

  /* Agents */
  const people = agentsFrom(agents);
  const heldAgents = new Map((await db.all("SELECT id, photo, photo_id FROM agents")).map((row) => [row.id, row]));
  for (const person of people) {
    const before = heldAgents.get(person.id);
    person.photoUrl = before && before.photo_id === person.photo?.id ? before.photo : "";
    if (before?.photo && !person.photoUrl) orphans.push(before.photo);
    await saveAgent(db, person, now);
  }
  const currentAgents = new Set(people.map((person) => person.id));
  for (const [id, row] of heldAgents) {
    if (currentAgents.has(id)) continue;
    if (row.photo) orphans.push(row.photo);
    await db.run("DELETE FROM agents WHERE id = ?", id);
  }
  result.agents = people.length;

  /* Pictures not yet in our storage */
  const jobs = [
    ...places.flatMap((place) => place.photos.filter((photo) => !photo.url).map((photo) => ({ photo, folder: "places", done: () => savePlace(db, place, now) }))),
    ...people.filter((person) => person.photo && !person.photoUrl).map((person) => ({
      photo: person.photo,
      folder: "agents",
      done: (url) => { person.photoUrl = url; return saveAgent(db, person, now); }
    }))
  ];
  const total = places.reduce((sum, place) => sum + place.photos.length, 0) + people.filter((person) => person.photo).length;
  result.photos.total = total;
  if (jobs.length && s3Config()) {
    let next = 0;
    const worker = async () => {
      while (next < jobs.length && Date.now() < deadline) {
        const job = jobs[next];
        next += 1;
        try {
          const url = await copyOne(job.photo, job.folder);
          job.photo.url = url;
          await job.done(url);
          result.photos.copied += 1;
        } catch {
          result.photos.failed += 1;
        }
      }
    };
    await Promise.all(Array.from({ length: COPIERS }, worker));
  }
  result.photos.pending = jobs.length - result.photos.copied;
  result.photos.stored = total - result.photos.pending;

  // Pictures nothing points at any more. A failure only leaves an unused file behind.
  for (const url of new Set(orphans.filter(Boolean))) {
    const key = keyFromUrl(url);
    if (key) await deleteObject(key).catch(() => false);
  }
  return result;
}

/* ---------- Reading Airtable ---------- */

async function fetchTable(config, table) {
  const records = [];
  let offset = "";
  do {
    const query = new URLSearchParams({ pageSize: "100" });
    if (offset) query.set("offset", offset);
    const response = await fetch(`https://api.airtable.com/v0/${config.base}/${table}?${query}`, {
      headers: { Authorization: `Bearer ${config.token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000)
    });
    if (!response.ok) throw new Error(`Airtable refused the request (${response.status})`);
    const body = await response.json();
    records.push(...(body.records || []));
    offset = body.offset || "";
  } while (offset);
  return records;
}

// One place per name, joining what the two tables hold about it. Pure.
// [{ id, name, areaId, kind, facts, photos: [{ id, src, type, label }] }]
export function placesFrom(neighborhoods, subs) {
  const nameOf = new Map(neighborhoods.map((record) => [record.id, clean(record.fields?.Name)]));
  const byKey = new Map();
  const at = (name) => {
    const key = name.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, { name, parents: [], rows: [] });
    return byKey.get(key);
  };
  for (const record of [...neighborhoods, ...subs]) {
    const row = record.fields || {};
    const name = clean(row.Name);
    if (!name) continue;
    const place = at(name);
    place.rows.push(row);
    for (const link of [...list(row["Parent Neighborhood"]), ...list(row["Main Neighborhood"])]) {
      if (nameOf.get(link)) place.parents.push(nameOf.get(link));
    }
  }

  const places = [];
  for (const [key, place] of byKey) {
    const ownArea = AREA_IDS[key];
    const parentArea = place.parents.map((name) => AREA_IDS[name.toLowerCase()]).find(Boolean) || "";
    const photos = photosOf(place.rows);
    const facts = factsOf(place.rows);
    // "Featured" is a tick box in Airtable; "Featured Order" a number, lowest first.
    const featured = place.rows.some((row) => row.Featured === true || /^(yes|true|1)$/i.test(clean(row.Featured)));
    const order = Math.min(...place.rows.map((row) => Number(row["Featured Order"])).filter((value) => value > 0), 999);
    // A place with neither a picture nor anything to say is of no use to a page, unless it is featured.
    if (!photos.length && !Object.keys(facts).length && !featured) continue;
    if (!ownArea && !parentArea) continue;
    places.push({
      id: ownArea || slugify(place.name),
      name: place.name,
      areaId: ownArea || parentArea,
      kind: ownArea ? "area" : "part",
      facts,
      photos,
      featured,
      featuredOrder: featured ? order : 0
    });
  }
  return places;
}

function photosOf(rows) {
  const seen = new Set();
  const photos = [];
  const take = (row, field, label) => {
    for (const file of list(row[field])) {
      if (!file?.id || !file.url || !/^image\/(jpeg|png|webp)$/.test(file.type || "")) continue;
      // The same picture is often attached in both tables.
      const same = `${file.filename}|${file.size}`;
      if (seen.has(file.id) || seen.has(same)) continue;
      seen.add(file.id);
      seen.add(same);
      const small = file.size > FULL_SIZE_BYTES ? file.thumbnails?.large?.url : "";
      photos.push({ id: file.id, src: small || file.url, type: small ? "image/jpeg" : file.type, label });
    }
  };
  for (const row of rows) for (const field of VIEW_FIELDS) take(row, field, "");
  for (const row of rows) for (const [field, label] of NAMED_FIELDS) take(row, field, label);
  return photos.slice(0, MAX_PHOTOS);
}

function factsOf(rows) {
  const facts = {};
  const firstOf = (field) => rows.map((row) => clean(row[field])).find(Boolean) || "";
  const named = (stem) => [1, 2, 3].map((n) => firstOf(`${stem} ${n}`)).filter(Boolean);
  const description = rows.map((row) => String(row.Description || "").trim()).find(Boolean);
  if (description) facts.description = description;
  const tags = rows.map((row) => list(row["Lifestyle Tags"]).map(clean).filter(Boolean)).find((items) => items.length);
  if (tags) facts.tags = tags;
  for (const [key, stem] of [["schools", "Key School"], ["hospitals", "Key Hospital"], ["landmarks", "Key Landmark"]]) {
    if (named(stem).length) facts[key] = named(stem);
  }
  return facts;
}

// [{ id, name, role, phone, photo: { id, src, type } | null }]
export function agentsFrom(records) {
  return records
    .map((record) => {
      const row = record.fields || {};
      // The agent's picture, under whichever of these names the column has.
      const files = ["Profile Image", "Profile Picture", "Profile Photo", "Photo", "Picture", "Image", "Headshot"].flatMap((column) => list(row[column]));
      const file = files.find((item) => item?.id && item.url && /^image\//.test(item.type || ""));
      return {
        id: record.id,
        name: clean(row.Name),
        role: clean(row.Role),
        phone: clean(row["Phone Number"]),
        // For lead assignment. "Agent Email" is needed; the other three are optional columns.
        email: clean([row["Agent Email"] || row.Email || row["Email Address"]].flat()[0]).toLowerCase(),
        areas: list(row["Areas Covered"] || row.Areas || row.Coverage).map(clean).filter(Boolean).join(", "),
        specialty: list(row.Specialty || row.Specialties).map(clean).filter(Boolean).join(", "),
        available: /inactive|unavailable|leave|away/i.test(clean(row.Availability || row.Status)) ? 0 : 1,
        // A face is shown small, so Airtable's 900-pixel copy is plenty.
        photo: file ? { id: file.id, src: file.thumbnails?.large?.url || file.url, type: file.thumbnails?.large?.url ? "image/jpeg" : file.type } : null
      };
    })
    .filter((person) => person.name);
}

/* ---------- Writing ---------- */

async function savePlace(db, place, now) {
  const photos = place.photos.filter((photo) => photo.url).map(({ id, url, label }) => ({ id, url, label }));
  await db.run(
    `INSERT INTO places (id, name, area_id, kind, facts, photos, featured, featured_order, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, area_id = excluded.area_id, kind = excluded.kind,
       facts = excluded.facts, photos = excluded.photos, featured = excluded.featured, featured_order = excluded.featured_order,
       updated_at = excluded.updated_at`,
    place.id, place.name, place.areaId, place.kind, JSON.stringify(place.facts), JSON.stringify(photos), place.featured ? 1 : 0, place.featuredOrder || 0, now
  );
}

async function saveAgent(db, person, now) {
  await db.run(
    `INSERT INTO agents (id, name, role, phone, photo, photo_id, email, areas, specialty, available, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, role = excluded.role, phone = excluded.phone,
       photo = excluded.photo, photo_id = excluded.photo_id, email = excluded.email, areas = excluded.areas,
       specialty = excluded.specialty, available = excluded.available, updated_at = excluded.updated_at`,
    person.id, person.name, person.role, person.phone, person.photoUrl || "", person.photoUrl ? person.photo.id : "",
    person.email || "", person.areas || "", person.specialty || "", person.available ?? 1, now
  );
}

// Objects under listings/ are the public ones in the bucket, so these go there too.
async function copyOne(photo, folder) {
  const response = await fetch(photo.src, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Airtable photo answered ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  if (!body.length || body.length > PHOTO_BYTES) throw new Error("a photo is empty or over 12 MB");
  const sent = String(response.headers.get("content-type") || "").split(";")[0];
  const type = /^image\/(jpeg|png|webp)$/.test(sent) ? sent : photo.type;
  const extension = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[type] || "jpg";
  const key = `listings/${folder}/${photo.id}.${extension}`;
  await putObject(key, body, type);
  return publicUrl(key);
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

function clean(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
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
