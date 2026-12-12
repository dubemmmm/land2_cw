"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useCurrency } from "@/components/Currency";
import { BUDGETS, USD_BUDGETS } from "@/lib/budgets";
import { formatUsd } from "@/lib/money";
import { STANDARD_PLOT, formatSqm } from "@/lib/plot";
import { Card } from "@/app/listings/ListingsTemplate";

// Archivo in every width from condensed to wide: the page is set in this one family.
const FONT = "https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&display=swap";
const SECTIONS = [
  { id: "prices", label: "Prices" },
  { id: "budget", label: "Your budget" },
  { id: "areas", label: "Area by area" },
  { id: "new", label: "New plots" }
];
// The budget slider's stops: Find land's, without its last "no limit" stop, so
// a "See them" link opens that page at exactly this budget.
const NAIRA_STOPS = BUDGETS.slice(0, -1);
const DOLLAR_STOPS = USD_BUDGETS.slice(0, -1);

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const plots = (count) => `${count.toLocaleString("en-US")} ${count === 1 ? "plot" : "plots"}`;
const shortDate = (day) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

// The Briefing: the day's statement, then one question per section. Nothing
// moves on its own; bars move only in answer to the visitor.
export default function BriefingTemplate({ brief, newest, date, listingsPath = "/listings" }) {
  const { areas } = brief;
  const { money } = useCurrency();
  const busiest = areas.reduce((top, area) => (area.count > top.count ? area : top), areas[0]);
  const [areaId, setAreaId] = useState(busiest.id);
  const area = areas.find((item) => item.id === areaId) || busiest;
  const priced = areas.filter((item) => item.median);
  const dearest = priced[0];
  const cheapest = priced.at(-1);

  function look(id) {
    setAreaId(id);
    document.getElementById("areas")?.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });
  }

  return (
    <>
      <link rel="stylesheet" href={FONT} precedence="default" />
      <header className="bt-head">
        <p>{date}</p>
        <h1>{plots(brief.total)} of land are for sale across {areas.length} parts of Lagos.</h1>
        <p className="bt-lead">
          {brief.newCount ? <><a href="#new">{plots(brief.newCount)} {brief.newCount === 1 ? "was" : "were"} added in the last 7 days.</a> </> : null}
          {dearest && cheapest && dearest !== cheapest
            ? <>Land is cheapest in {cheapest.name}, at about <b>{money(cheapest.median)} per m²</b>, and dearest in {dearest.name}, at about <b>{money(dearest.median)}</b>. </>
            : null}
          {brief.middlePrice ? <>Half of the plots with a price ask less than <b>{money(brief.middlePrice)}</b>.</> : null}
        </p>
      </header>

      <JumpNav />
      <Prices areas={areas} comparedWith={brief.comparedWith} chosen={area.id} onPick={look} />
      <Budget areas={areas} listingsPath={listingsPath} />
      <Closer areas={areas} area={area} onPick={setAreaId} listingsPath={listingsPath} />
      <Newest brief={brief} newest={newest} areas={areas} listingsPath={listingsPath} />
    </>
  );
}

/* ---------- Where am I on the page ---------- */

function JumpNav() {
  const [current, setCurrent] = useState("");
  useEffect(() => {
    const watcher = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) setCurrent(entry.target.id);
    }, { rootMargin: "-30% 0px -60% 0px" });
    for (const section of SECTIONS) {
      const node = document.getElementById(section.id);
      if (node) watcher.observe(node);
    }
    return () => watcher.disconnect();
  }, []);
  return (
    <nav className="bt-jump" aria-label="On this page">
      {SECTIONS.map((section) => (
        <a key={section.id} href={`#${section.id}`} className={current === section.id ? "is-on" : ""} aria-current={current === section.id ? "true" : undefined}>
          {section.label}
        </a>
      ))}
    </nav>
  );
}

/* ---------- Prices: one row per area, each bar drawn to the same scale ---------- */

function Prices({ areas, comparedWith, chosen, onPick }) {
  const { money } = useCurrency();
  const [basis, setBasis] = useState("sqm");
  const value = (area) => (basis === "sqm" ? area.median : area.standardPlot) || 0;
  const top = Math.max(...areas.map(value)) || 1;

  return (
    <section className="bt-section" id="prices" aria-labelledby="bt-prices-title">
      <div className="bt-section-head is-row">
        <div>
          <h2 id="bt-prices-title">What land costs in each area</h2>
          <p>
            The typical asking price today, dearest first. A standard Lagos plot is {STANDARD_PLOT.sqm} m²,
            or {STANDARD_PLOT.frontage} m by {STANDARD_PLOT.depth} m. Choose an area to look closer.
          </p>
        </div>
        <div className="bt-switch" role="group" aria-label="Show the price of">
          <button type="button" className={basis === "sqm" ? "is-on" : ""} aria-pressed={basis === "sqm"} onClick={() => setBasis("sqm")}>One m²</button>
          <button type="button" className={basis === "plot" ? "is-on" : ""} aria-pressed={basis === "plot"} onClick={() => setBasis("plot")}>A standard plot</button>
        </div>
      </div>
      <ol className="bt-ladder">
        {areas.map((area) => (
          <li key={area.id}>
            <button type="button" className={area.id === chosen ? "is-on" : ""} onClick={() => onPick(area.id)}
              aria-label={`${area.name}: ${value(area) ? money(value(area)) : "too few plots to say"}, ${plots(area.count)} listed. Look closer.`}>
              <span className="bt-ladder-name">{area.name}<small>{plots(area.count)}</small></span>
              <span className="bt-track" aria-hidden="true">
                {value(area) ? <i style={{ width: `${Math.max(1.5, (value(area) / top) * 100)}%` }} /> : null}
              </span>
              <span className="bt-ladder-value">
                {value(area) ? <b>{money(value(area))}</b> : <span>Too few plots to say</span>}
                {comparedWith && area.change !== null
                  ? <small className={area.change < 0 ? "is-down" : ""}>{changeText(area.change)} since {shortDate(comparedWith)}</small>
                  : null}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function changeText(change) {
  if (change === 0) return "No change";
  return `${change > 0 ? "Up" : "Down"} ${Math.abs(change)}%`;
}

/* ---------- Budget: drag, and see where it reaches ---------- */

function Budget({ areas, listingsPath }) {
  const { currency, rate, money } = useCurrency();
  const inDollars = currency === "USD" && rate > 0;
  const stops = inDollars ? DOLLAR_STOPS : NAIRA_STOPS;
  const [stop, setStop] = useState(NAIRA_STOPS.indexOf(500e6));
  const chosen = stops[stop];
  const budget = inDollars ? chosen * rate : chosen;
  const write = (amount) => (inDollars ? formatUsd(amount) : money(amount));
  // Kept in one order, busiest first, so each bar stays put while it moves.
  const rows = [...areas]
    .sort((a, b) => b.pricedCount - a.pricedCount)
    .map((area) => ({ ...area, within: area.prices.filter((price) => price <= budget).length, from: area.prices[0] || 0 }));
  const affordable = rows.reduce((sum, row) => sum + row.within, 0);
  const reached = rows.filter((row) => row.within).length;
  const total = rows.reduce((sum, row) => sum + row.pricedCount, 0);

  return (
    <section className="bt-section" id="budget" aria-labelledby="bt-budget-title">
      <div className="bt-section-head">
        <h2 id="bt-budget-title">What your budget buys</h2>
        <p>Drag the slider to your budget. It is counted against the full asking price of each plot.</p>
      </div>

      <div className="bt-budget">
        <div className="bt-dial">
          <p className="bt-amount">{write(chosen)}</p>
          <input className="ls-range" type="range" min={0} max={stops.length - 1} step={1} value={stop}
            aria-label="Your budget" aria-valuetext={write(chosen)}
            style={{ "--fill": `${(stop / (stops.length - 1)) * 100}%` }}
            onChange={(event) => setStop(Number(event.target.value))} />
          <div className="ls-range-ends"><span>{write(stops[0])}</span><span>{write(stops.at(-1))}</span></div>
          <p className="bt-answer" aria-live="polite">
            {affordable
              ? <>Enough for <b>{affordable.toLocaleString("en-US")}</b> of the {total.toLocaleString("en-US")} priced plots, in {reached} {reached === 1 ? "area" : "areas"}.</>
              : <>No plot is listed at this price or less. Raise the budget to see where it starts to reach.</>}
          </p>
        </div>

        <ul className="bt-reach">
          {rows.map((row) => {
            const inner = (
              <>
                <strong>{row.name}</strong>
                <span className="bt-track" aria-hidden="true"><i style={{ width: `${row.pricedCount ? (row.within / row.pricedCount) * 100 : 0}%` }} /></span>
                <span className="bt-reach-count">{row.within ? `${row.within} of ${row.pricedCount}` : row.from ? `Starts at ${money(row.from)}` : "No prices"}</span>
                <em>{row.within ? "See them" : ""}</em>
              </>
            );
            return (
              <li key={row.id} className={row.within ? "" : "is-out"}>
                {row.within
                  ? <Link href={`${listingsPath}?location=${row.id}&budget=${chosen}`} prefetch={false} aria-label={`${row.name}: ${plots(row.within)} within ${write(chosen)}. See them.`}>{inner}</Link>
                  : <div>{inner}</div>}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* ---------- One area, closely ---------- */

function Closer({ areas, area, onPick, listingsPath }) {
  const { money } = useCurrency();
  return (
    <section className="bt-section" id="areas" aria-labelledby="bt-closer-title">
      <div className="bt-section-head">
        <h2 id="bt-closer-title">Area by area</h2>
      </div>
      <div className="bt-tabs" role="tablist" aria-label="Area">
        {areas.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={item.id === area.id} className={item.id === area.id ? "is-on" : ""} onClick={() => onPick(item.id)}>
            {item.name}
          </button>
        ))}
      </div>

      <div className="bt-area" role="tabpanel">
        <div className="bt-area-top">
          <div className="bt-area-facts">
            <h3>{area.name}</h3>
            <p>{plots(area.count)} listed{area.newCount ? `, ${area.newCount} added in the last 7 days` : ""}.</p>
            <dl>
              <div>
                <dt>Typical price per m²</dt>
                <dd>{area.median ? money(area.median) : "Too few plots to say"}</dd>
              </div>
              {area.low && area.high ? (
                <div>
                  <dt>Most plots ask between</dt>
                  <dd>{money(area.low)} and {money(area.high)}</dd>
                </div>
              ) : null}
              {area.medianSize ? (
                <div>
                  <dt>Typical plot size</dt>
                  <dd>{formatSqm(area.medianSize)} m²<small>{inPlots(area.medianSize)}</small></dd>
                </div>
              ) : null}
            </dl>
            <Link className="bt-btn" href={`${listingsPath}?location=${area.id}`} prefetch={false}>
              See the {plots(area.count)} in {area.name}
            </Link>
          </div>
          {area.photo ? (
            <figure className="bt-area-photo">
              <img src={area.photo.src} alt={`A view of ${area.photo.place}`} loading="lazy" />
              {area.photo.more?.length ? (
                <div className="bt-area-more">
                  {area.photo.more.map((src) => <img src={src} alt="" loading="lazy" key={src} />)}
                </div>
              ) : null}
              <figcaption>{area.photo.more?.length ? "Views" : "A view"} of {area.photo.place}, not of any listed plot.</figcaption>
            </figure>
          ) : null}
        </div>

        <div className="bt-trio">
          {area.then ? <ThenAndNow area={area} money={money} /> : null}
          <Bars title="Title documents" note="What the seller says the land is held under. Ask to see it before you pay." rows={area.titles} total={area.count} />
          <Bars title="Plot sizes" note={`Counted in standard plots of ${STANDARD_PLOT.sqm} m².`} rows={area.sizes} total={area.count} />
        </div>
      </div>
    </section>
  );
}

function inPlots(sqm) {
  const ratio = sqm / STANDARD_PLOT.sqm;
  if (ratio < 0.75) return "smaller than a standard plot";
  if (ratio < 1.25) return "about one standard plot";
  return `about ${Number(ratio.toFixed(1))} standard plots`;
}

// The 2023 area average beside today's typical asking price, as two bars on
// one scale. They are measured differently, and the note says so.
function ThenAndNow({ area, money }) {
  const { then, median } = area;
  const top = Math.max(then.value, median);
  return (
    <div className="bt-bars">
      <h4>{then.year} and today, per m²</h4>
      <ul>
        <li>
          <span>{then.year} average</span>
          <span className="bt-track" aria-hidden="true"><i className="is-soft" style={{ width: `${(then.value / top) * 100}%` }} /></span>
          <b>{money(then.value)}</b>
        </li>
        <li>
          <span>Asking today</span>
          <span className="bt-track" aria-hidden="true"><i style={{ width: `${(median / top) * 100}%` }} /></span>
          <b>{money(median)}</b>
        </li>
      </ul>
      <p>
        The {then.year} figure is an average for the whole area and today's is the middle asking price, so read the gap as a guide.
        The asking price is now recorded every day, and this will grow into a month-by-month record.
      </p>
    </div>
  );
}

// A short list of counts, each drawn to the same scale with its number beside it.
function Bars({ title, note, rows, total }) {
  const top = Math.max(...rows.map((row) => row.count), 1);
  return (
    <div className="bt-bars">
      <h4>{title}</h4>
      <ul>
        {rows.map((row) => (
          <li key={row.label} title={`${row.label}: ${row.count} of ${total} plots`}>
            <span>{row.label}{row.hint ? <small>{row.hint}</small> : null}</span>
            <span className="bt-track" aria-hidden="true">{row.count ? <i className={row.muted ? "is-soft" : ""} style={{ width: `${Math.max(2, (row.count / top) * 100)}%` }} /> : null}</span>
            <b>{row.count}</b>
          </li>
        ))}
      </ul>
      <p>{note}</p>
    </div>
  );
}

/* ---------- The newest plots, as Find land shows them ---------- */

function Newest({ brief, newest, areas, listingsPath }) {
  if (!newest.length) return null;
  const medians = new Map(areas.map((area) => [area.id, area.median]));
  return (
    <section className="bt-section" id="new" aria-labelledby="bt-new-title">
      <div className="bt-section-head">
        <h2 id="bt-new-title">{brief.newCount ? "New this week" : "The latest plots"}</h2>
        <p>
          {brief.newCount > newest.length
            ? `The ${newest.length} newest of ${plots(brief.newCount)} added in the last 7 days. `
            : "The most recent plots to be listed. "}
          <Link href={listingsPath}>See every plot, newest first</Link>
        </p>
      </div>
      <ul className="ls-grid">
        {newest.map((listing) => (
          <li key={listing.id}>
            <Card listing={listing} place={{ name: listing.neighborhoodName, median: medians.get(listing.neighborhoodId) || null }} base={listingsPath} />
          </li>
        ))}
      </ul>
    </section>
  );
}
