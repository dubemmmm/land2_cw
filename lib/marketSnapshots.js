import { getDb } from "./database.js";
import { getListingStats } from "./listingStats.js";

// A daily record of each area's plot count and median asking price per m².
// The listings themselves hold only today's figures; this is what lets the
// Briefing say how they have moved.

const DAY_MS = 86_400_000;

export async function recordMarketSnapshot(day = new Date().toISOString().slice(0, 10)) {
  const stats = await getListingStats();
  const db = await getDb();
  const rows = [["all", stats.all], ...Object.entries(stats.areas)];
  for (const [areaId, area] of rows) {
    await db.run(
      `INSERT INTO market_snapshots (day, area_id, plots, median) VALUES (?, ?, ?, ?)
       ON CONFLICT(day, area_id) DO UPDATE SET plots = excluded.plots, median = excluded.median`,
      day, areaId, area.count, area.median
    );
  }
}

// The record to compare today with: the oldest one from the last five weeks
// that is at least a week old. null until there is one.
// { day, areas: { [areaId]: { plots, median } } }
export async function getEarlierSnapshot(now = Date.now()) {
  const from = new Date(now - 35 * DAY_MS).toISOString().slice(0, 10);
  const to = new Date(now - 7 * DAY_MS).toISOString().slice(0, 10);
  const db = await getDb();
  const first = await db.get("SELECT MIN(day) AS day FROM market_snapshots WHERE day >= ? AND day <= ?", from, to);
  if (!first?.day) return null;
  const rows = await db.all("SELECT area_id, plots, median FROM market_snapshots WHERE day = ?", first.day);
  const areas = {};
  for (const row of rows) areas[row.area_id] = { plots: Number(row.plots) || 0, median: Number(row.median) || null };
  return { day: first.day, areas };
}
