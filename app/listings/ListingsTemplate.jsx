"use client";

import Link from "next/link";
import { ArrowRight, Check, LayoutGrid, List, Map as MapIcon, MapPin, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import AreaMap from "./AreaMap";
import AerialView from "@/components/AerialView";
import { useCurrency } from "@/components/Currency";
import { hasAerial } from "@/lib/aerial";
import { BUDGETS, USD_BUDGETS, budgetStopFor } from "@/lib/budgets";
import { againstMedian } from "@/lib/listingMath";
import { formatUsd } from "@/lib/money";
import { areaPhoto, photo } from "@/lib/photos";
import { formatSqm, headlinePrice, quotedPrice } from "@/lib/plot";

const PAGE_SIZE = 24;
// Archivo in every width from condensed to wide: the page is set in this one family.
const FONT = "https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&display=swap";
// Areas that belong to a larger one but are priced on their own, because land
// there costs very differently. They are listed under their parent.
const PART_OF = {
  "banana-island": "ikoyi",
  "eko-atlantic": "victoria-island",
  oniru: "victoria-island",
  ajah: "lekki",
  "ibeju-lekki": "lekki"
};
// A part of an area (Old Ikoyi, Admiralty Way) is offered as a filter once this many plots are in it.
const PART_FROM = 3;
const slug = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const SORTS = [
  { id: "newest", label: "Newest" },
  { id: "price-low", label: "Lowest price" },
  { id: "price-high", label: "Highest price" },
  { id: "size-high", label: "Largest plot" }
];

// The values a field takes across the plots, most common first.
function valuesOf(listings, field) {
  const counts = new Map();
  for (const listing of listings) if (listing[field]) counts.set(listing[field], (counts.get(listing[field]) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([value]) => value);
}

// The listings page: the areas as photographs, the filters in a bar across the
// top, and the plots as pictures or as a table.
// The last budget stop means "no limit"; the same number stands for a bound that is not set.
const NONE = BUDGETS.length - 1;
// Plot sizes to choose between, in m². A standard Lagos plot is 648 m².
const SIZES = [300, 500, 650, 1000, 1500, 2000, 3000, 5000, 10000, 20000, 50000, 100000];

export default function ListingsTemplate({ listings, areas, featured = [], fx = null, basePath = "/listings", initialArea = "all", initialBudget = 0, initialPart = "", initialUse = "", isAdmin = false }) {
  const [area, setArea] = useState(areas.some((item) => item.id === initialArea) ? initialArea : "all");
  const [part, setPart] = useState(initialPart);
  const [query, setQuery] = useState("");
  // The budget and the plot size each have a lower and an upper bound. A bound
  // is a stop on its list; NONE means it is not set.
  const [budgetStop, setBudgetStop] = useState(() => budgetStopFor(initialBudget));
  const [budgetFrom, setBudgetFrom] = useState(NONE);
  const [sizeFrom, setSizeFrom] = useState(NONE);
  const [sizeTo, setSizeTo] = useState(NONE);
  const [moreOpen, setMoreOpen] = useState(() => budgetStopFor(initialBudget) !== NONE);
  const [landUse, setLandUse] = useState(() => (listings.some((listing) => listing.landUse === initialUse) ? initialUse : ""));
  const [offer, setOffer] = useState("");
  const [titleDoc, setTitleDoc] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [view, setView] = useState("grid");
  const [shown, setShown] = useState(PAGE_SIZE);
  const [mapOpen, setMapOpen] = useState(false);
  const mine = useMemo(() => listings.filter((listing) => isAdmin || listing.workflowStatus === "Published"), [isAdmin, listings]);
  // Counts come from the plots this viewer can see, so they always agree with the list.
  const places = useMemo(() => {
    const counts = new Map();
    for (const listing of mine) counts.set(listing.neighborhoodId, (counts.get(listing.neighborhoodId) || 0) + 1);
    const withPlots = areas
      .map((item) => ({ ...item, count: counts.get(item.id) || 0 }))
      .filter((item) => item.count)
      .sort((a, b) => b.count - a.count);
    // Busiest first, each area followed by the parts listed under it.
    const parentOf = (item) => withPlots.find((other) => other.id === PART_OF[item.id]) || null;
    return withPlots
      .filter((item) => !parentOf(item))
      .flatMap((item) => [item, ...withPlots.filter((other) => parentOf(other) === item).map((other) => ({ ...other, partOf: item.name }))]);
  }, [areas, mine]);
  const placeById = useMemo(() => new Map(places.map((item) => [item.id, item])), [places]);
  // Featured estates and areas that have plots to show: [{ ...place, count, from }].
  const picks = useMemo(() => featured
    .map((place) => {
      const own = mine.filter((listing) => listing.neighborhoodId === place.areaId && (place.kind === "area" || slug(listing.estate) === place.id));
      const prices = own.map((listing) => listing.askingPrice).filter((price) => price > 0);
      return { ...place, count: own.length, from: prices.length ? Math.min(...prices) : 0 };
    })
    .filter((place) => place.count), [featured, mine]);
  const landUses = useMemo(() => valuesOf(mine, "landUse"), [mine]);
  const offers = useMemo(() => valuesOf(mine, "offerType"), [mine]);
  const documents = useMemo(() => valuesOf(mine, "titleDocument").slice(0, 6), [mine]);
  const current = placeById.get(area) || null;
  // The named parts of the chosen area, busiest first: [{ id, name, count }].
  const parts = useMemo(() => {
    if (!current) return [];
    const counts = new Map();
    for (const listing of mine) {
      if (listing.neighborhoodId !== current.id || !listing.estate || listing.estate === current.name) continue;
      const id = slug(listing.estate);
      counts.set(id, { id, name: listing.estate, count: (counts.get(id)?.count || 0) + 1 });
    }
    const found = [...counts.values()].filter((item) => item.count >= PART_FROM || item.id === part).sort((a, b) => b.count - a.count);
    // One part holding every plot in the area is no choice at all.
    const inArea = mine.filter((listing) => listing.neighborhoodId === current.id).length;
    return found.length === 1 && found[0].count === inArea && !part ? [] : found;
  }, [current, mine, part]);
  const currentPart = parts.find((item) => item.id === part) || null;

  const { currency, rate, money } = useCurrency();
  const inDollars = currency === "USD" && rate > 0;
  // The budget is compared in naira whichever currency it was chosen in.
  const budget = inDollars ? USD_BUDGETS[budgetStop] * rate : BUDGETS[budgetStop];
  const budgetText = inDollars ? formatUsd(USD_BUDGETS[budgetStop]) : money(budget);
  const budgetMin = budgetFrom === NONE ? 0 : inDollars ? USD_BUDGETS[budgetFrom] * rate : BUDGETS[budgetFrom];
  const budgetMinText = budgetFrom === NONE ? "" : inDollars ? formatUsd(USD_BUDGETS[budgetFrom]) : money(budgetMin);
  const sizeMin = sizeFrom === NONE ? 0 : SIZES[sizeFrom];
  const sizeMax = sizeTo === NONE ? 0 : SIZES[sizeTo];

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return mine
      .filter((listing) => {
        if (current && listing.neighborhoodId !== current.id) return false;
        if (currentPart && slug(listing.estate) !== currentPart.id) return false;
        // A plot with no price or no size cannot be shown to fit a bound on it.
        if (budget && !(listing.askingPrice > 0 && listing.askingPrice <= budget)) return false;
        if (budgetMin && !(listing.askingPrice >= budgetMin)) return false;
        if (sizeMin && !(listing.sizeSqm >= sizeMin)) return false;
        if (sizeMax && !(listing.sizeSqm > 0 && listing.sizeSqm <= sizeMax)) return false;
        if (landUse && listing.landUse !== landUse) return false;
        if (offer && listing.offerType !== offer) return false;
        if (titleDoc && listing.titleDocument !== titleDoc) return false;
        if (needle && ![listing.title, listing.neighborhoodName, listing.estate, listing.titleDocument, listing.sourceId].some((value) => String(value || "").toLowerCase().includes(needle))) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "price-low") return (a.askingPrice || Infinity) - (b.askingPrice || Infinity);
        if (sortBy === "price-high") return (b.askingPrice || 0) - (a.askingPrice || 0);
        if (sortBy === "size-high") return b.sizeSqm - a.sizeSqm;
        return String(b.listedAt).localeCompare(String(a.listedAt));
      });
  }, [budget, budgetMin, current, currentPart, landUse, mine, offer, query, sizeMax, sizeMin, sortBy, titleDoc]);

  // What the header says about the plots on show.
  const figures = useMemo(() => {
    const rates = visible.map((listing) => (listing.askingPrice ? listing.pricePerSqm : 0)).filter((value) => value > 0).sort((a, b) => a - b);
    const sizes = visible.map((listing) => listing.sizeSqm).filter((value) => value > 0).sort((a, b) => a - b);
    const middle = rates.length ? (rates.length % 2 ? rates[(rates.length - 1) / 2] : (rates[rates.length / 2 - 1] + rates[rates.length / 2]) / 2) : 0;
    return {
      middle: rates.length >= 3 ? middle : 0,
      smallest: sizes[0] || 0,
      largest: sizes[sizes.length - 1] || 0,
      areas: new Set(visible.map((listing) => listing.neighborhoodId)).size
    };
  }, [visible]);

  useEffect(() => {
    setShown(PAGE_SIZE);
  }, [area, budgetFrom, budgetStop, landUse, offer, part, query, sizeFrom, sizeTo, sortBy, titleDoc, view]);

  // The address keeps the area and the part, so a filtered list can be shared.
  function address(location, within) {
    const params = new URLSearchParams(window.location.search);
    if (location === "all") params.delete("location");
    else params.set("location", location);
    if (within) params.set("part", within);
    else params.delete("part");
    const search = params.toString();
    window.history.replaceState(null, "", search ? `${basePath}?${search}` : basePath);
  }

  function choose(next) {
    const value = next === area ? "all" : next;
    setArea(value);
    setPart("");
    address(value, "");
  }

  // A featured estate opens its area with that part chosen; a featured area opens the area.
  function choosePick(place) {
    const within = place.kind === "area" ? "" : place.id;
    const already = area === place.areaId && part === within;
    setArea(already ? "all" : place.areaId);
    setPart(already ? "" : within);
    address(already ? "all" : place.areaId, already ? "" : within);
  }

  function choosePart(next) {
    setPart(next);
    address(area, next);
  }

  // Every choice in force, each with the way to undo it.
  const chosen = [
    current ? { label: current.name, clear: () => choose("all") } : null,
    currentPart ? { label: currentPart.name, clear: () => choosePart("") } : null,
    budget || budgetMin
      ? { label: budget && budgetMin ? `${budgetMinText} to ${budgetText}` : budget ? `Up to ${budgetText}` : `From ${budgetMinText}`, clear: () => { setBudgetStop(NONE); setBudgetFrom(NONE); } }
      : null,
    sizeMin || sizeMax
      ? { label: sizeMin && sizeMax ? `${formatSqm(sizeMin)} to ${formatSqm(sizeMax)} m²` : sizeMax ? `Up to ${formatSqm(sizeMax)} m²` : `From ${formatSqm(sizeMin)} m²`, clear: () => { setSizeFrom(NONE); setSizeTo(NONE); } }
      : null,
    landUse ? { label: landUse, clear: () => setLandUse("") } : null,
    offer ? { label: offer, clear: () => setOffer("") } : null,
    titleDoc ? { label: titleDoc, clear: () => setTitleDoc("") } : null,
    query.trim() ? { label: `“${query.trim()}”`, clear: () => setQuery("") } : null
  ].filter(Boolean);

  // How many of the choices behind "More filters" are in force.
  const moreCount = (budget || budgetMin ? 1 : 0) + (sizeMin || sizeMax ? 1 : 0);

  function clearAll() {
    chosen.forEach((item) => item.clear());
  }

  const plots = `${visible.length.toLocaleString("en-US")} ${visible.length === 1 ? "plot" : "plots"}`;

  return (
    <div className="ls">
      <link rel="stylesheet" href={FONT} precedence="default" />
      <div className="ls-main">
        <header className="ls-top">
          <div className="ls-top-text">
            <h1>Land for sale in {currentPart ? currentPart.name : current ? current.name : "Lagos"}</h1>
            <p>
              {current?.median ? <>Most sellers in {current.name} ask around <b>{money(current.median)} per m²</b>.</> : <>Every plot with its size, use and asking price, and how that price sits against its area.</>}
              {current?.partOf ? <> It is part of {current.partOf}, priced on its own.</> : null}
              {current ? <> <Link href={`/locations/${current.id}`}>About {current.name}</Link></> : null}
            </p>
          </div>
          <dl className="ls-figs">
            <div><dd>{visible.length.toLocaleString("en-US")}</dd><dt>{visible.length === 1 ? "Plot" : "Plots"}{chosen.length ? " matching" : " listed"}</dt></div>
            {figures.middle ? <div><dd>{money(figures.middle)}</dd><dt>Middle asking price per m²</dt></div> : null}
            {figures.largest ? <div><dd>{figures.smallest === figures.largest ? formatSqm(figures.largest) : `${formatSqm(figures.smallest)} to ${formatSqm(figures.largest)}`}<i> m²</i></dd><dt>Plot sizes</dt></div> : null}
            {!current && figures.areas > 1 ? <div><dd>{figures.areas}</dd><dt>Neighbourhoods</dt></div> : null}
          </dl>
        </header>

        {picks.length ? (
          <section className="ls-picks" aria-labelledby="ls-picks">
            <h2 id="ls-picks">Featured estates</h2>
            <p>Estates CW is selling in now.</p>
            <div className="ls-picks-row">
              {picks.map((place) => {
                const on = area === place.areaId && part === (place.kind === "area" ? "" : place.id);
                const picture = place.photo || areaPhoto(place.areaId, 960)?.src;
                return (
                  <button type="button" className={`ls-pick ${on ? "is-on" : ""}`} aria-pressed={on} onClick={() => choosePick(place)} key={place.id}>
                    {picture ? <img src={picture} alt="" loading="lazy" /> : null}
                    <span className="ls-pick-text">
                      <b>{place.name}</b>
                      <small>
                        {place.kind === "part" && place.areaName ? `${place.areaName}, ` : ""}
                        {place.count} {place.count === 1 ? "plot" : "plots"}{place.from ? `, from ${money(place.from)}` : ""}
                      </small>
                    </span>
                    {on ? <i aria-hidden="true"><Check size={15} /></i> : null}
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        {picks.length ? (
          <div className="ls-rail-head">
            <h2>All neighbourhoods</h2>
            <p>Every area with plots listed. Choose one to see only its plots.</p>
          </div>
        ) : null}
        <div className="ls-rail" role="group" aria-label="Choose an area">
          <button type="button" className={`ls-rail-tile ${!current ? "is-on" : ""}`} aria-pressed={!current} onClick={() => choose("all")}>
            <span className="ls-rail-pic">
              <img src={photo("skyline", 500).src} alt="" loading="lazy" />
              {!current ? <i aria-hidden="true"><Check size={14} /></i> : null}
            </span>
            <b>All of Lagos</b>
            <small>{mine.length} {mine.length === 1 ? "plot" : "plots"}</small>
          </button>
          {places.map((place) => {
            const picture = areaPhoto(place.id, 500);
            return (
              <button type="button" className={`ls-rail-tile ${area === place.id ? "is-on" : ""}`} aria-pressed={area === place.id} aria-label={`${place.name}${place.partOf ? `, part of ${place.partOf}` : ""}, ${place.count} ${place.count === 1 ? "plot" : "plots"}`} onClick={() => choose(place.id)} key={place.id}>
                <span className="ls-rail-pic">
                  {picture ? <img src={picture.src} alt="" loading="lazy" /> : null}
                  {area === place.id ? <i aria-hidden="true"><Check size={14} /></i> : null}
                </span>
                <b>{place.name}</b>
                <small>{place.count} {place.count === 1 ? "plot" : "plots"}{place.median ? `, ${money(place.median)} per m²` : ""}</small>
              </button>
            );
          })}
        </div>

        <form className="ls-bar" aria-label="Filters" onSubmit={(event) => event.preventDefault()}>
          <label className="ls-field is-search">
            <span>Search</span>
            <span className="ls-search">
              <Search size={16} aria-hidden="true" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={isAdmin ? "Estate, street or reference" : "Estate or street"} aria-label="Search the plots" />
              {query ? <button type="button" aria-label="Clear the search" onClick={() => setQuery("")}><X size={15} aria-hidden="true" /></button> : null}
            </span>
          </label>
          <Pick title="Land use" any="Any use" options={landUses} value={landUse} onChange={setLandUse} />
          <Pick title="Title document" any="Any title" options={documents} value={titleDoc} onChange={setTitleDoc} />
          <Pick title="Offer" any="Any offer" options={offers} value={offer} onChange={setOffer} />
          <button type="button" className={`ls-filters ${moreOpen ? "is-open" : ""}`} aria-expanded={moreOpen} aria-controls="ls-bounds" onClick={() => setMoreOpen((open) => !open)}>
            <SlidersHorizontal size={16} aria-hidden="true" />
            More filters
            {moreCount ? <b>{moreCount}</b> : null}
          </button>
          <button type="button" className="ls-clear" disabled={!chosen.length} onClick={clearAll}>Clear filters</button>

          {moreOpen ? (
            <div className="ls-bounds-row" id="ls-bounds">
              <div className="ls-bound" role="group" aria-label="Budget">
                <p>Budget</p>
                <label>
                  <span>From</span>
                  <select value={budgetFrom} onChange={(event) => setBudgetFrom(Number(event.target.value))}>
                    <option value={NONE}>No minimum</option>
                    {BUDGETS.slice(0, NONE).map((amount, stop) => (budgetStop === NONE || stop <= budgetStop ? <option value={stop} key={stop}>{inDollars ? formatUsd(USD_BUDGETS[stop]) : money(amount)}</option> : null))}
                  </select>
                </label>
                <label>
                  <span>To</span>
                  <select value={budgetStop} onChange={(event) => setBudgetStop(Number(event.target.value))}>
                    <option value={NONE}>No maximum</option>
                    {BUDGETS.slice(0, NONE).map((amount, stop) => (budgetFrom === NONE || stop >= budgetFrom ? <option value={stop} key={stop}>{inDollars ? formatUsd(USD_BUDGETS[stop]) : money(amount)}</option> : null))}
                  </select>
                </label>
              </div>
              <div className="ls-bound" role="group" aria-label="Plot size">
                <p>Plot size</p>
                <label>
                  <span>From</span>
                  <select value={sizeFrom} onChange={(event) => setSizeFrom(Number(event.target.value))}>
                    <option value={NONE}>No minimum</option>
                    {SIZES.map((sqm, stop) => (sizeTo === NONE || stop <= sizeTo ? <option value={stop} key={stop}>{formatSqm(sqm)} m²</option> : null))}
                  </select>
                </label>
                <label>
                  <span>To</span>
                  <select value={sizeTo} onChange={(event) => setSizeTo(Number(event.target.value))}>
                    <option value={NONE}>No maximum</option>
                    {SIZES.map((sqm, stop) => (sizeFrom === NONE || stop >= sizeFrom ? <option value={stop} key={stop}>{formatSqm(sqm)} m²</option> : null))}
                  </select>
                </label>
              </div>
            </div>
          ) : null}
        </form>

        {parts.length ? (
          <div className="ls-parts">
            <span>Part of {current.name}</span>
            <div className="ls-choices" role="group" aria-label={`Part of ${current.name}`}>
              <button type="button" className={!currentPart ? "is-on" : ""} aria-pressed={!currentPart} onClick={() => choosePart("")}>All of {current.name}</button>
              {parts.map((item) => (
                <button type="button" className={item.id === part ? "is-on" : ""} aria-pressed={item.id === part} onClick={() => choosePart(item.id === part ? "" : item.id)} key={item.id}>
                  {item.name} <small>{item.count}</small>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="ls-tools">
          <p className="ls-count"><b>{plots}</b>{chosen.length ? " match" : ""}</p>
          <label className="ls-tool ls-sort">
            <span>Sort</span>
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label="Sort the plots">
              {SORTS.map((sort) => <option value={sort.id} key={sort.id}>{sort.label}</option>)}
            </select>
          </label>
          <div className="ls-views" role="group" aria-label="How to show the plots">
            <button type="button" className={view === "grid" ? "is-on" : ""} aria-pressed={view === "grid"} aria-label="Pictures" title="Pictures" onClick={() => setView("grid")}><LayoutGrid size={16} aria-hidden="true" /></button>
            <button type="button" className={view === "list" ? "is-on" : ""} aria-pressed={view === "list"} aria-label="Table" title="Table" onClick={() => setView("list")}><List size={16} aria-hidden="true" /></button>
          </div>
          <button type="button" className={`ls-tool ls-map-btn ${mapOpen ? "is-on" : ""}`} aria-pressed={mapOpen} onClick={() => setMapOpen((open) => !open)}>
            <MapIcon size={16} aria-hidden="true" />
            <span>Map</span>
          </button>
        </div>

        {chosen.length ? (
          <ul className="ls-chosen" aria-label="Filters in use">
            {chosen.map((item) => (
              <li key={item.label}>
                <button type="button" onClick={item.clear} aria-label={`Remove ${item.label}`}>{item.label}<X size={13} aria-hidden="true" /></button>
              </li>
            ))}
            {chosen.length > 1 ? <li><button type="button" className="is-all" onClick={clearAll}>Clear all</button></li> : null}
          </ul>
        ) : null}

        {mapOpen ? (
          <div className="ls-map">
            <AreaMap areas={places.filter((item) => item.center)} selected={area} onChoose={choose} />
          </div>
        ) : null}

        {!visible.length ? (
          <div className="ls-empty">
            <p>No plots match these filters.</p>
            <span>Raise the budget or remove a filter to see more.</span>
            <button type="button" className="ls-done" onClick={clearAll}>Clear all filters</button>
          </div>
        ) : view === "grid" ? (
          <ul className="ls-grid" data-mo-group="">
            {visible.slice(0, shown).map((listing) => (
              <li key={listing.id}><Card listing={listing} place={placeById.get(listing.neighborhoodId)} base={basePath} /></li>
            ))}
          </ul>
        ) : (
          <div className="ls-table" role="table" aria-label="Plots">
            <div className="ls-thead" role="row">
              <span role="columnheader">Plot</span>
              <span role="columnheader" className="is-num">Size</span>
              <span role="columnheader" className="is-use">Land use</span>
              <span role="columnheader" className="is-doc">Title</span>
              <span role="columnheader" className="is-num is-rate">Per m²</span>
              <span role="columnheader" className="is-num">Asking</span>
            </div>
            {visible.slice(0, shown).map((listing) => (
              <Row listing={listing} place={placeById.get(listing.neighborhoodId)} base={basePath} key={listing.id} />
            ))}
          </div>
        )}

        {shown < visible.length ? (
          <div className="ls-more">
            <button type="button" className="ls-tool" onClick={() => setShown((count) => count + PAGE_SIZE)}>Show more plots</button>
            <span>Showing {shown} of {visible.length.toLocaleString("en-US")}</span>
          </div>
        ) : null}

        <aside className="ls-cta" data-mo="rise">
          <div>
            <h2>Not sure how far your budget goes?</h2>
            <p>See how much land it buys in each neighbourhood, then come back to the plots that fit.</p>
          </div>
          <div className="ls-cta-links">
            <Link className="cw-btn cw-btn-accent" href="/#budget">Try the budget tool <ArrowRight size={16} /></Link>
            <Link className="cw-btn cw-btn-outline" href="/#prices">Compare prices</Link>
          </div>
        </aside>

        {isAdmin ? <p className="ls-foot"><Link href="/data/listings">Listings sync</Link></p> : null}
      </div>
    </div>
  );
}

// One filter as a labelled list to choose from.
function Pick({ title, any, options, value, onChange }) {
  if (options.length < 2) return null;
  return (
    <label className="ls-field">
      <span>{title}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{any}</option>
        {options.map((option) => <option value={option} key={option}>{option}</option>)}
      </select>
    </label>
  );
}

/* ---------- What a card and a table row both say about a plot ---------- */
function useDescribed(listing, place) {
  const { currency, rate, money } = useCurrency();
  const inDollars = currency === "USD" && rate > 0;
  const diff = againstMedian(listing, place?.median);
  const offMarket = listing.listingStatus !== "Available" ? listing.listingStatus : "";
  return {
    price: headlinePrice(listing, money).value || "Price on request",
    rate: listing.askingPrice && listing.pricePerSqm ? money(listing.pricePerSqm) : "",
    // A dollar listing shown in naira also says what the seller quoted; in dollars it already does.
    quoted: listing.converted && !inDollars ? quotedPrice(listing).split(" ")[0] : "",
    size: listing.sizeSqm ? `${formatSqm(listing.sizeSqm)} m²` : "",
    where: [listing.neighborhoodName, listing.estate && listing.estate !== listing.neighborhoodName ? listing.estate : ""].filter(Boolean).join(", "),
    offMarket,
    notes: [listing.offerType !== "Sale" ? listing.offerType : "", listing.workflowStatus === "Draft" ? "Draft" : ""].filter(Boolean),
    diff,
    verdict: diff === null ? "" : Math.abs(diff) < 3 ? `Typical for ${place.name}` : `${Math.abs(diff)}% ${diff > 0 ? "above" : "below"} typical for ${place.name}`
  };
}

// The plot's own photo or plan, shown whole. A plot without one is shown as
// its area from above when `aerial` is set, with the boundary marked and its
// size drawn to scale. Otherwise, and for an area with no boundary on file, it
// is lettered with its size, the way a plot is marked on its own wall.
export function Picture({ listing, size, aerial = false }) {
  if (!listing.photo && aerial && hasAerial(listing.neighborhoodId)) {
    return (
      <span className="ls-pic is-aerial">
        <AerialView areaId={listing.neighborhoodId} areaName={listing.neighborhoodName} estate={listing.estate} sizeSqm={listing.sizeSqm} />
      </span>
    );
  }
  if (!listing.photo) {
    return (
      <span className="ls-plate">
        <span>{size ? <b>{size.replace(" m²", "")}<i>m²</i></b> : <b className="is-words">Size not stated</b>}</span>
      </span>
    );
  }
  return (
    <span className="ls-pic" style={{ "--pic": `url(${JSON.stringify(listing.photo)})` }}>
      <img src={listing.photo} alt="" loading="lazy" />
    </span>
  );
}

function Verdict({ diff, text }) {
  if (!text) return null;
  return <span className={`ls-verdict ${diff < -2 ? "is-below" : ""}`}>{text}</span>;
}

// Also the card under "Similar plots" on a plot's own page. Every card has the
// same rows, each a fixed height, so a grid of them lines up whatever a plot
// has to say: where, a two-line title, price beside its rate, size and use,
// and how the price sits against the area (left blank when that is not known).
export function Card({ listing, place, base = "/listings" }) {
  const { price, rate, quoted, size, where, offMarket, notes, diff, verdict } = useDescribed(listing, place);
  const pills = [listing.titleDocument, ...notes].filter(Boolean).slice(0, 2);
  return (
    <Link className={`ls-card ${offMarket ? "is-off" : ""}`} href={`${base}/${listing.id}`} prefetch={false}>
      <span className="ls-card-top">
        <Picture listing={listing} size={size} aerial />
        {pills.length || offMarket ? (
          <span className="ls-pills">
            {offMarket ? <em className="ls-pill is-off">{offMarket}</em> : null}
            {pills.map((pill) => <em className="ls-pill" key={pill}>{pill}</em>)}
          </span>
        ) : null}
      </span>
      <span className="ls-card-body">
        <span className="ls-c-where">{where}</span>
        <span className="ls-c-title">{listing.title}</span>
        <span className="ls-c-price">
          <b>{price}</b>
          <small>{rate ? `${rate} per m²` : quoted ? `quoted ${quoted}` : ""}</small>
        </span>
        <span className="ls-c-sub">{[size || "Size not stated", listing.landUse].filter(Boolean).join(", ")}</span>
        <span className={`ls-c-note ${diff !== null && diff < -2 ? "is-below" : ""}`}>{verdict || "\u00a0"}</span>
      </span>
    </Link>
  );
}

function Row({ listing, place, base = "/listings" }) {
  const { price, rate, size, where, offMarket, notes, diff, verdict } = useDescribed(listing, place);
  return (
    <Link className={`ls-row ${offMarket ? "is-off" : ""}`} role="row" href={`${base}/${listing.id}`} prefetch={false}>
      <span className="ls-row-plot" role="cell">
        <Picture listing={listing} size={size} />
        <span>
          <span className="ls-title">{listing.title}</span>
          <span className="ls-meta">{[where, ...notes].filter(Boolean).join(", ")}{offMarket ? <em className="ls-off">{offMarket}</em> : null}</span>
        </span>
      </span>
      <span className="is-num" role="cell">{size || "Not stated"}</span>
      <span className="is-use" role="cell">{listing.landUse || "Not stated"}</span>
      <span className="is-doc" role="cell">{listing.titleDocument || "Not stated"}</span>
      <span className="is-num is-rate" role="cell">{rate}</span>
      <span className="is-num ls-row-price" role="cell">
        <b>{price}</b>
        <Verdict diff={diff} text={verdict} />
      </span>
    </Link>
  );
}
