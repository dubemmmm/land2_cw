import { getListingStats } from "../listingStats.js";
import { getLandListing, getLandListings } from "../listingStore.js";
import { getNeighborhoods } from "../neighborhoodStore.js";
import { getPlaces } from "../placeStore.js";
import { realPhoto } from "../plot.js";

// The lookups the chat assistant may call. Three rules hold here, in code:
// - Read-only: every function only reads through the site's public readers.
// - Privacy: only published plots, and only the fields in publicPlot(). The
//   agent's name and phone, CW's reference and the source link never leave.
// - Bad input is safe: a wrong argument comes back as { error } for the model
//   to correct, never as a thrown fault.

const MAX_RESULTS = 8;
const text = (value, max = 80) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const amount = (value) => (Number(value) > 0 ? Number(value) : 0);
const fold = (value) => text(value, 120).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function publicPlot(listing, full = false) {
  return {
    id: listing.id,
    page: `/listings/${listing.id}`,
    title: listing.title,
    area: listing.neighborhoodName,
    estate: listing.estate || null,
    size_sqm: listing.sizeSqm || null,
    land_use: listing.landUse || null,
    offer: listing.offerType,
    asking_price_naira: listing.askingPrice ? Math.round(listing.askingPrice) : null,
    price_per_sqm_naira: listing.askingPrice && listing.pricePerSqm ? Math.round(listing.pricePerSqm) : null,
    title_document: listing.titleDocument || "Not stated",
    listed: listing.listedAt || null,
    has_own_photo: Boolean(realPhoto(listing.photos)),
    description: text(listing.description, full ? 1200 : 200)
  };
}

// An area named loosely ("VI", "lekki phase 1", "ikoyi") to its record, or null.
async function findArea(name) {
  const wanted = fold(name);
  if (!wanted) return null;
  const areas = (await getNeighborhoods()).map((area) => ({ id: area.id, name: area.name }));
  const short = { vi: "victoria island", "v i": "victoria island", lekki1: "lekki phase 1" }[wanted] || wanted;
  return (
    areas.find((area) => fold(area.id) === short || fold(area.name) === short) ||
    areas.find((area) => fold(area.name).startsWith(short)) ||
    areas.find((area) => fold(area.name).includes(short) || short.includes(fold(area.name))) ||
    null
  );
}

async function areaNames() {
  const stats = await getListingStats();
  return (await getNeighborhoods()).filter((area) => stats.areas[area.id]?.count).map((area) => area.name);
}

async function unknownArea(name) {
  return { error: `No area called "${text(name)}" has plots listed. Areas with plots: ${(await areaNames()).join(", ")}.` };
}

async function searchPlots(args) {
  const area = args.area ? await findArea(args.area) : null;
  if (args.area && !area) return unknownArea(args.area);
  const minPrice = amount(args.min_price_naira);
  const maxPrice = amount(args.max_price_naira);
  const minSize = amount(args.min_size_sqm);
  const maxSize = amount(args.max_size_sqm);
  if (minPrice && maxPrice && minPrice > maxPrice) return { error: "min_price_naira is larger than max_price_naira." };
  if (minSize && maxSize && minSize > maxSize) return { error: "min_size_sqm is larger than max_size_sqm." };
  const estate = fold(args.estate);
  const use = fold(args.land_use);
  const title = fold(args.title_document);
  const offer = fold(args.offer);
  const words = fold(args.keywords).split(" ").filter(Boolean);

  const found = (await getLandListings({ summary: true })).filter((listing) => {
    if (area && listing.neighborhoodId !== area.id) return false;
    if (estate && !fold(listing.estate).includes(estate)) return false;
    // A plot with no price or size cannot be shown to fit a bound on it.
    if (minPrice && !(listing.askingPrice >= minPrice)) return false;
    if (maxPrice && !(listing.askingPrice > 0 && listing.askingPrice <= maxPrice)) return false;
    if (minSize && !(listing.sizeSqm >= minSize)) return false;
    if (maxSize && !(listing.sizeSqm > 0 && listing.sizeSqm <= maxSize)) return false;
    if (use && !fold(listing.landUse).includes(use)) return false;
    if (title && !fold(listing.titleDocument).includes(title)) return false;
    if (offer && !fold(listing.offerType).includes(offer)) return false;
    if (words.length && !words.every((word) => fold(`${listing.title} ${listing.estate} ${listing.description}`).includes(word))) return false;
    return true;
  });

  const sort = ["newest", "price_low", "price_high", "size_high", "size_low"].includes(args.sort) ? args.sort : "newest";
  if (sort === "price_low") found.sort((a, b) => (a.askingPrice || Infinity) - (b.askingPrice || Infinity));
  if (sort === "price_high") found.sort((a, b) => (b.askingPrice || 0) - (a.askingPrice || 0));
  if (sort === "size_high") found.sort((a, b) => b.sizeSqm - a.sizeSqm);
  if (sort === "size_low") found.sort((a, b) => (a.sizeSqm || Infinity) - (b.sizeSqm || Infinity));

  const shown = found.slice(0, MAX_RESULTS);
  return {
    result: { total_matching: found.length, shown: shown.length, plots: shown.map((listing) => publicPlot(listing)) },
    status: `Checking plots${area ? ` in ${area.name}` : ""}`
  };
}

async function getPlot(args) {
  const id = text(args.id, 160);
  if (!id) return { error: "Give the plot's id, as returned by search_plots." };
  const listing = await getLandListing(id);
  if (!listing) return { error: "No published plot has that id. Use search_plots to find plots." };
  const stats = (await getListingStats()).areas[listing.neighborhoodId];
  return {
    result: { plot: publicPlot(listing, true), area_typical_price_per_sqm_naira: stats?.median ?? "Too few plots in this area to say" },
    status: "Reading the plot's details"
  };
}

async function getAreaOverview(args) {
  const area = await findArea(args.area);
  if (!area) return unknownArea(args.area);
  const [stats, places] = await Promise.all([getListingStats(), getPlaces()]);
  const figures = stats.areas[area.id];
  if (!figures) return { result: { area: area.name, plots_listed: 0, note: "No plots are listed in this area at the moment." }, status: `Checking ${area.name}` };
  const listings = (await getLandListings({ summary: true })).filter((listing) => listing.neighborhoodId === area.id);
  const sizes = listings.map((listing) => listing.sizeSqm).filter((size) => size > 0);
  const prices = listings.map((listing) => listing.askingPrice).filter((price) => price > 0);
  return {
    result: {
      area: area.name,
      plots_listed: figures.count,
      typical_price_per_sqm_naira: figures.median ?? "Too few priced plots to say",
      middle_half_of_prices_per_sqm_naira: figures.median ? [figures.lowerQuartile, figures.upperQuartile] : null,
      typical_plot_size_sqm: figures.medianSize,
      smallest_plot_sqm: sizes.length ? Math.min(...sizes) : null,
      largest_plot_sqm: sizes.length ? Math.max(...sizes) : null,
      lowest_asking_price_naira: prices.length ? Math.round(Math.min(...prices)) : null,
      highest_asking_price_naira: prices.length ? Math.round(Math.max(...prices)) : null,
      title_documents: figures.byTitle,
      land_uses: figures.byUse,
      parts_of_the_area: places.parts(area.id).map((part) => part.name).slice(0, 20),
      latest_listing: figures.latestListedAt || null
    },
    status: `Checking ${area.name}`
  };
}

async function findBelowTypical(args) {
  const area = args.area ? await findArea(args.area) : null;
  if (args.area && !area) return unknownArea(args.area);
  const stats = await getListingStats();
  const found = (await getLandListings({ summary: true }))
    .filter((listing) => (!area || listing.neighborhoodId === area.id) && listing.askingPrice > 0 && listing.pricePerSqm > 0)
    .map((listing) => ({ listing, typical: stats.areas[listing.neighborhoodId]?.median || 0 }))
    .filter((item) => item.typical && item.listing.pricePerSqm < item.typical * 0.95)
    .map((item) => ({ ...item, below: Math.round((1 - item.listing.pricePerSqm / item.typical) * 100) }))
    .sort((a, b) => b.below - a.below);
  const shown = found.slice(0, MAX_RESULTS);
  return {
    result: {
      note: "Only areas with enough priced plots to give a typical price are compared. A lower asking price is not a valuation: size, title document and position can explain it.",
      total_matching: found.length,
      plots: shown.map((item) => ({ ...publicPlot(item.listing), area_typical_price_per_sqm_naira: item.typical, percent_below_typical: item.below }))
    },
    status: "Comparing asking prices with each area"
  };
}

async function whatBudgetBuys(args) {
  const budget = amount(args.budget_naira);
  if (!budget) return { error: "Give budget_naira as a number of naira, for example 500000000." };
  const priced = (await getLandListings({ summary: true })).filter((listing) => listing.askingPrice > 0);
  const areas = new Map();
  for (const listing of priced) {
    const entry = areas.get(listing.neighborhoodId) || { area: listing.neighborhoodName, priced_plots: 0, within_budget: 0, lowest_asking_price_naira: Infinity };
    entry.priced_plots += 1;
    if (listing.askingPrice <= budget) entry.within_budget += 1;
    entry.lowest_asking_price_naira = Math.min(entry.lowest_asking_price_naira, Math.round(listing.askingPrice));
    areas.set(listing.neighborhoodId, entry);
  }
  const within = priced.filter((listing) => listing.askingPrice <= budget).sort((a, b) => b.askingPrice - a.askingPrice);
  return {
    result: {
      budget_naira: budget,
      priced_plots: priced.length,
      within_budget: within.length,
      by_area: [...areas.values()].sort((a, b) => b.within_budget - a.within_budget || a.lowest_asking_price_naira - b.lowest_asking_price_naira),
      closest_to_budget: within.slice(0, 5).map((listing) => publicPlot(listing))
    },
    status: "Working out what that budget buys"
  };
}

const RUN = { search_plots: searchPlots, get_plot: getPlot, get_area_overview: getAreaOverview, find_below_typical: findBelowTypical, what_budget_buys: whatBudgetBuys };

// { result, status }. A fault inside a lookup is reported to the model, not thrown.
export async function runTool(name, rawArguments) {
  const run = RUN[name];
  if (!run) return { result: { error: `There is no lookup called ${text(name)}.` }, status: "" };
  let args;
  try {
    args = rawArguments ? JSON.parse(rawArguments) : {};
  } catch {
    return { result: { error: "The arguments were not valid JSON. Send them again." }, status: "" };
  }
  if (!args || typeof args !== "object" || Array.isArray(args)) args = {};
  try {
    const out = await run(args);
    return out.error ? { result: { error: out.error }, status: "" } : { result: out.result, status: out.status || "" };
  } catch (error) {
    console.error(`[assistant] ${name} failed:`, error);
    return { result: { error: "That lookup failed. Answer from what you have, or say the data could not be read just now." }, status: "" };
  }
}

const fn = (name, description, properties, required = []) => ({ type: "function", function: { name, description, parameters: { type: "object", properties, required, additionalProperties: false } } });
const AREA = { type: "string", description: "Neighbourhood name, for example Ikoyi, Lekki Phase 1, Victoria Island." };

export const TOOLS = [
  fn("search_plots", "Find plots of land for sale. All filters are optional. Returns up to 8 plots and the total number that match.", {
    area: AREA,
    estate: { type: "string", description: "Estate or part of an area, for example Banana Island, Old Ikoyi." },
    min_price_naira: { type: "number", description: "Lowest full asking price, in naira." },
    max_price_naira: { type: "number", description: "Highest full asking price, in naira." },
    min_size_sqm: { type: "number" },
    max_size_sqm: { type: "number" },
    land_use: { type: "string", description: "Residential, Commercial or Mixed-use." },
    title_document: { type: "string", description: "For example C of O, Governor's Consent, Deed of Assignment." },
    offer: { type: "string", description: "Sale, Joint venture or Lease." },
    keywords: { type: "string", description: "Words to find in the title or description, for example waterfront, corner." },
    sort: { type: "string", enum: ["newest", "price_low", "price_high", "size_high", "size_low"] }
  }),
  fn("get_plot", "Full details of one plot, by the id search_plots returned.", { id: { type: "string" } }, ["id"]),
  fn("get_area_overview", "Figures for one neighbourhood: plots listed, typical asking price per square metre, sizes, title documents and its parts.", { area: AREA }, ["area"]),
  fn("find_below_typical", "Plots asking less per square metre than the typical price of their own area. Optionally within one area.", { area: AREA }),
  fn("what_budget_buys", "For a budget in naira: how many plots fit, in which areas, and the plots closest to the budget.", { budget_naira: { type: "number" } }, ["budget_naira"])
];
