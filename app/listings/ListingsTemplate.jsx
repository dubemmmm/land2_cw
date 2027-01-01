"use client";

import Link from "next/link";
import { LayoutGrid, List, Map as MapIcon, PanelLeftClose, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import AreaMap from "./AreaMap";
import AerialView from "@/components/AerialView";
import { rateText, useCurrency } from "@/components/Currency";
import { AERIAL_CREDIT, hasAerial } from "@/lib/aerial";
import { BUDGETS, USD_BUDGETS, budgetStopFor } from "@/lib/budgets";
import { againstMedian } from "@/lib/listingMath";
import { formatUsd } from "@/lib/money";
import { formatSqm, headlinePrice, quotedPrice } from "@/lib/plot";

const PAGE_SIZE = 24;
// Archivo in every width from condensed to wide: the page is set in this one family.
const FONT = "https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&display=swap";
const WIDE = "(min-width: 961px)";
const SIDE_KEY = "sqm-listings-side";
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

// The listings page: filters in a panel that can be put away, plots as pictures
// or as a table. On a phone the panel slides over the page instead.
export default function ListingsTemplate({ listings, areas, fx = null, basePath = "/listings", initialArea = "all", initialBudget = 0, initialPart = "", isAdmin = false }) {
  const [area, setArea] = useState(areas.some((item) => item.id === initialArea) ? initialArea : "all");
  const [part, setPart] = useState(initialPart);
  const [query, setQuery] = useState("");
  const [budgetStop, setBudgetStop] = useState(() => budgetStopFor(initialBudget));
  const [landUse, setLandUse] = useState("");
  const [offer, setOffer] = useState("");
  const [titleDoc, setTitleDoc] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [view, setView] = useState("grid");
  const [shown, setShown] = useState(PAGE_SIZE);
  const [mapOpen, setMapOpen] = useState(false);
  // null until the browser says how wide it is: the stylesheet then shows the
  // panel on a wide screen and keeps it away on a narrow one.
  const [side, setSide] = useState(null);

  useEffect(() => {
    const wide = window.matchMedia(WIDE);
    const settle = () => setSide(wide.matches ? window.localStorage.getItem(SIDE_KEY) !== "closed" : false);
    settle();
    wide.addEventListener("change", settle);
    return () => wide.removeEventListener("change", settle);
  }, []);

  // On a phone the open panel covers the page, so Escape puts it away.
  useEffect(() => {
    if (!side) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape" && !window.matchMedia(WIDE).matches) setSide(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [side]);

  function showSide(open) {
    setSide(open);
    if (window.matchMedia(WIDE).matches) window.localStorage.setItem(SIDE_KEY, open ? "open" : "closed");
  }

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

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return mine
      .filter((listing) => {
        if (current && listing.neighborhoodId !== current.id) return false;
        if (currentPart && slug(listing.estate) !== currentPart.id) return false;
        if (budget && !(listing.askingPrice > 0 && listing.askingPrice <= budget)) return false;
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
  }, [budget, current, currentPart, landUse, mine, offer, query, sortBy, titleDoc]);

  useEffect(() => {
    setShown(PAGE_SIZE);
  }, [area, budgetStop, landUse, offer, part, query, sortBy, titleDoc, view]);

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

  function choosePart(next) {
    setPart(next);
    address(area, next);
  }

  // Every choice in force, each with the way to undo it.
  const chosen = [
    current ? { label: current.name, clear: () => choose("all") } : null,
    currentPart ? { label: currentPart.name, clear: () => choosePart("") } : null,
    budget ? { label: `Up to ${budgetText}`, clear: () => setBudgetStop(BUDGETS.length - 1) } : null,
    landUse ? { label: landUse, clear: () => setLandUse("") } : null,
    offer ? { label: offer, clear: () => setOffer("") } : null,
    titleDoc ? { label: titleDoc, clear: () => setTitleDoc("") } : null,
    query.trim() ? { label: `“${query.trim()}”`, clear: () => setQuery("") } : null
  ].filter(Boolean);

  function clearAll() {
    chosen.forEach((item) => item.clear());
  }

  const state = side === null ? "" : side ? "is-side-open" : "is-side-closed";
  const plots = `${visible.length.toLocaleString("en-US")} ${visible.length === 1 ? "plot" : "plots"}`;

  return (
    <div className={`ls ${state}`}>
      <link rel="stylesheet" href={FONT} precedence="default" />
      <button type="button" className="ls-scrim" aria-label="Close filters" tabIndex={-1} onClick={() => showSide(false)} />

      <aside className="ls-side" id="ls-side" aria-label="Filters">
        <div className="ls-side-inner">
          <header className="ls-side-head">
            <h2>Filters</h2>
            <button type="button" className="ls-icon-btn" aria-label="Hide filters" title="Hide filters" onClick={() => showSide(false)}>
              <PanelLeftClose size={18} aria-hidden="true" />
            </button>
          </header>

          <div className="ls-side-scroll">
            <section className="ls-group">
              <h3>Area</h3>
              <div className="ls-areas">
                <button type="button" className={`ls-area ${!current ? "is-on" : ""}`} aria-pressed={!current} onClick={() => choose("all")}>
                  <b>All of Lagos</b>
                  <span>{mine.length}</span>
                </button>
                {places.map((place) => (
                  <button type="button" className={`ls-area ${place.partOf ? "is-part" : ""} ${area === place.id ? "is-on" : ""}`} aria-pressed={area === place.id} aria-label={place.partOf ? `${place.name}, part of ${place.partOf}, ${place.count} plots` : undefined} onClick={() => choose(place.id)} key={place.id}>
                    <b>{place.name}</b>
                    <span>{place.count}</span>
                  </button>
                ))}
              </div>
            </section>

            {parts.length ? (
              <section className="ls-group">
                <h3>Part of {current.name}</h3>
                <div className="ls-choices" role="group" aria-label={`Part of ${current.name}`}>
                  <button type="button" className={!currentPart ? "is-on" : ""} aria-pressed={!currentPart} onClick={() => choosePart("")}>All of {current.name}</button>
                  {parts.map((item) => (
                    <button type="button" className={item.id === part ? "is-on" : ""} aria-pressed={item.id === part} onClick={() => choosePart(item.id === part ? "" : item.id)} key={item.id}>
                      {item.name} <small>{item.count}</small>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="ls-group">
              <h3><label htmlFor="ls-budget">Budget</label></h3>
              <p className="ls-budget">{budget ? <>Up to <b>{budgetText}</b></> : <b>Any budget</b>}</p>
              <input
                id="ls-budget"
                className="ls-range"
                type="range"
                min="0"
                max={BUDGETS.length - 1}
                step="1"
                value={budgetStop}
                onChange={(event) => setBudgetStop(Number(event.target.value))}
                aria-valuetext={budget ? `Up to ${budgetText}` : "Any budget"}
                style={{ "--fill": `${(budgetStop / (BUDGETS.length - 1)) * 100}%` }}
              />
              <div className="ls-range-ends"><span>{inDollars ? formatUsd(USD_BUDGETS[0]) : money(BUDGETS[0])}</span><span>Any</span></div>
            </section>

            <Choices title="Land use" any="Any use" options={landUses} value={landUse} onChange={setLandUse} />
            <Choices title="Offer" any="Any offer" options={offers} value={offer} onChange={setOffer} />
            <Choices title="Title document" any="Any title" options={documents} value={titleDoc} onChange={setTitleDoc} />
          </div>

          <footer className="ls-side-foot">
            <button type="button" className="ls-text-btn" disabled={!chosen.length} onClick={clearAll}>Clear all</button>
            <button type="button" className="ls-done" onClick={() => showSide(false)}>Show {plots}</button>
          </footer>
        </div>
      </aside>

      <div className="ls-main">
        <header className="ls-head">
          <h1>Land for sale in {currentPart ? currentPart.name : current ? current.name : "Lagos"}</h1>
          <p>
            <b>{plots}</b>
            {chosen.length ? " match." : "."}
            {current?.median ? <> Most sellers in {current.name} ask around <b>{money(current.median)} per m²</b>.</> : null}
            {current?.partOf ? <> It is part of {current.partOf}, priced on its own.</> : null}
            {current ? <> <Link href={`/locations/${current.id}`}>About {current.name}</Link></> : null}
          </p>
        </header>

        <div className="ls-tools">
          <button type="button" className="ls-tool ls-filters-btn" aria-expanded={Boolean(side)} aria-controls="ls-side" onClick={() => showSide(true)}>
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>Filters</span>
            {chosen.length ? <em>{chosen.length}</em> : null}
          </button>
          <label className="ls-search">
            <Search size={16} aria-hidden="true" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={isAdmin ? "Search by estate, street or reference" : "Search by estate or street"} aria-label="Search the plots" />
            {query ? <button type="button" aria-label="Clear the search" onClick={() => setQuery("")}><X size={15} aria-hidden="true" /></button> : null}
          </label>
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
          <ul className="ls-grid">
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

        <p className="ls-foot">
          Prices are what sellers are asking, not what plots sold for. "Typical" is the middle asking price per m² in that area. A plot with no photo of its own is shown as its area from above: the line is the area's boundary, not the plot, and the small picture shows the plot's size to scale, not where it is. Ask us for more about any plot. {AERIAL_CREDIT}.
          {inDollars
            ? <> Naira prices are shown in dollars at {rateText(rate)}{fx?.asOf ? ` (rate of ${fx.asOf})` : ""}, with <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">rates by Exchange Rate API</a>.</>
            : fx && mine.some((listing) => listing.converted) ? <> Dollar prices are shown in naira at {rateText(fx.rate)}{fx.asOf ? ` (rate of ${fx.asOf})` : ""}, with <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">rates by Exchange Rate API</a>.</> : null}
          {isAdmin ? <> <Link href="/data/listings">Listings sync</Link>.</> : null}
        </p>
      </div>
    </div>
  );
}

// One filter as a row of buttons; pressing the chosen one again lets it go.
function Choices({ title, any, options, value, onChange }) {
  if (options.length < 2) return null;
  return (
    <section className="ls-group">
      <h3>{title}</h3>
      <div className="ls-choices" role="group" aria-label={title}>
        <button type="button" className={!value ? "is-on" : ""} aria-pressed={!value} onClick={() => onChange("")}>{any}</button>
        {options.map((option) => (
          <button type="button" className={value === option ? "is-on" : ""} aria-pressed={value === option} onClick={() => onChange(value === option ? "" : option)} key={option}>{option}</button>
        ))}
      </div>
    </section>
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

// Also the card under "Similar plots" on a plot's own page.
export function Card({ listing, place, base = "/listings" }) {
  const { price, rate, quoted, size, where, offMarket, notes, diff, verdict } = useDescribed(listing, place);
  const facts = [size, listing.landUse, listing.titleDocument, ...notes].filter(Boolean).join(", ");
  return (
    <Link className={`ls-card ${offMarket ? "is-off" : ""}`} href={`${base}/${listing.id}`} prefetch={false}>
      <span className="ls-card-top">
        <Picture listing={listing} size={size} aerial />
        {offMarket ? <em className="ls-off">{offMarket}</em> : null}
      </span>
      <span className="ls-price">
        <b>{price}</b>
        {rate ? <small>{rate} per m²{quoted ? `, quoted ${quoted}` : ""}</small> : null}
      </span>
      <span className="ls-title">{listing.title}</span>
      <span className="ls-meta">{where}</span>
      {facts ? <span className="ls-meta">{facts}</span> : null}
      <Verdict diff={diff} text={verdict} />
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
