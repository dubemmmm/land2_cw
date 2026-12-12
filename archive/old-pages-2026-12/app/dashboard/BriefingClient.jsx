"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useCurrency } from "@/components/Currency";
import { BUDGETS, USD_BUDGETS } from "@/lib/budgets";
import { formatUsd } from "@/lib/money";
import { STANDARD_PLOT, formatSqm } from "@/lib/plot";

// The Briefing a visitor works through: what is new, what land costs in each
// area, what a budget buys, and one area looked at closely. Everything moves in
// answer to the visitor (a slider, a row, a tab), and nothing moves for anyone
// who has asked their device for less motion.

const SECTIONS = [
  { id: "new", label: "New plots" },
  { id: "prices", label: "Prices" },
  { id: "budget", label: "Your budget" },
  { id: "areas", label: "Area by area" }
];
// The budget slider's stops: Find land's, without its last "no limit" stop, so
// a "See them" link opens that page at exactly this budget.
const NAIRA_STOPS = BUDGETS.slice(0, -1);
const DOLLAR_STOPS = USD_BUDGETS.slice(0, -1);

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const plots = (count) => `${count} ${count === 1 ? "plot" : "plots"}`;
const shortDate = (day) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

export default function BriefingClient({ brief, date }) {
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
      <header className="bf-head">
        <p className="bf-date">{date}</p>
        <h1 className="cw-pagehead-title">Briefing</h1>
        <p className="bf-lead">
          <b><Count value={brief.total} /></b> plots of land are listed across {areas.length} parts of Lagos
          {brief.newCount ? <>, and <a href="#new"><b><Count value={brief.newCount} /></b> {brief.newCount === 1 ? "was" : "were"} added in the last 7 days</a></> : null}.
        </p>
        {dearest && cheapest && dearest !== cheapest ? (
          <p className="bf-lead-rest">
            Land is cheapest in {cheapest.name}, at about {money(cheapest.median)} per m², and dearest in {dearest.name}, at about {money(dearest.median)}.
            {brief.middlePrice ? <> Half of the plots with a price ask less than {money(brief.middlePrice)}.</> : null}
          </p>
        ) : null}
      </header>

      <JumpNav />
      <NewPlots brief={brief} />
      <Prices areas={areas} comparedWith={brief.comparedWith} chosen={area.id} onPick={look} />
      <Budget areas={areas} />
      <Closer areas={areas} area={area} onPick={setAreaId} />
    </>
  );
}

/* ---------- Motion ---------- */

// Fades its contents up as they scroll into view, and lets the bars inside
// grow from nothing. Anything already on screen at load is left as it is.
function Reveal({ as: Tag = "div", className = "", children, ...rest }) {
  const ref = useRef(null);
  const [state, setState] = useState("");
  useEffect(() => {
    const node = ref.current;
    if (calm() || node.getBoundingClientRect().top < window.innerHeight * 0.92) return undefined;
    setState("is-waiting");
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setState("is-in");
      watcher.disconnect();
    }, { rootMargin: "0px 0px -10% 0px" });
    watcher.observe(node);
    return () => watcher.disconnect();
  }, []);
  return <Tag ref={ref} className={`bf-reveal ${state} ${className}`} {...rest}>{children}</Tag>;
}

// A number that glides to its new value when it changes.
function useGlide(target, ms = 380) {
  const [shown, setShown] = useState(target);
  const held = useRef(target);
  useEffect(() => {
    const from = held.current;
    if (from === target) return undefined;
    if (calm()) {
      held.current = target;
      setShown(target);
      return undefined;
    }
    const started = performance.now();
    let frame;
    const step = (now) => {
      const t = Math.min(1, (now - started) / ms);
      const value = from + (target - from) * (1 - (1 - t) ** 3);
      held.current = value;
      setShown(value);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return shown;
}

// A whole number that counts up once, when the page opens.
function Count({ value }) {
  const [target, setTarget] = useState(value);
  const first = useRef(true);
  useEffect(() => {
    if (!first.current || calm()) return;
    first.current = false;
    setTarget(0);
    const timer = setTimeout(() => setTarget(value), 60);
    return () => clearTimeout(timer);
  }, [value]);
  const shown = useGlide(target, 900);
  return <span className="sq-fig">{Math.round(shown).toLocaleString("en-US")}</span>;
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
    <nav className="bf-jump" aria-label="On this page">
      {SECTIONS.map((section) => (
        <a key={section.id} href={`#${section.id}`} className={current === section.id ? "is-on" : ""} aria-current={current === section.id ? "true" : undefined}>
          {section.label}
        </a>
      ))}
    </nav>
  );
}

/* ---------- New plots: a strip to swipe through ---------- */

function NewPlots({ brief }) {
  const { money } = useCurrency();
  const strip = useRef(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  const measure = () => {
    const node = strip.current;
    if (node) setEnds({ start: node.scrollLeft < 8, end: node.scrollLeft + node.clientWidth > node.scrollWidth - 8 });
  };
  useEffect(measure, []);
  const slide = (direction) => strip.current?.scrollBy({ left: direction * strip.current.clientWidth * 0.8, behavior: calm() ? "auto" : "smooth" });
  if (!brief.newest.length) return null;

  return (
    <Reveal as="section" className="bf-section" id="new" aria-labelledby="bf-new-title">
      <div className="bf-section-head bf-section-head-row">
        <div>
          <h2 id="bf-new-title">{brief.newCount ? "New this week" : "The latest plots"}</h2>
          <p>{brief.newCount > brief.newest.length ? `The ${brief.newest.length} newest of ${brief.newCount} plots added in the last 7 days.` : "The most recent plots to be listed."}</p>
        </div>
        <div className="bf-arrows">
          <button type="button" onClick={() => slide(-1)} disabled={ends.start} aria-label="Earlier plots"><ArrowLeft size={18} aria-hidden="true" /></button>
          <button type="button" onClick={() => slide(1)} disabled={ends.end} aria-label="More plots"><ArrowRight size={18} aria-hidden="true" /></button>
        </div>
      </div>
      <ul className="bf-strip" ref={strip} onScroll={measure}>
        {brief.newest.map((plot) => (
          <li key={plot.id}>
            <Link className="bf-card" href={`/listings/${plot.id}`} prefetch={false}>
              <span className="bf-card-img">
                {plot.photo ? <img src={plot.photo} alt="" loading="lazy" /> : <span>{plot.area}</span>}
                <em>{plot.daysOld === 0 ? "Today" : plot.daysOld === 1 ? "Yesterday" : `${plot.daysOld} days ago`}</em>
              </span>
              <strong>{plot.title}</strong>
              <small>{[plot.area, plot.sizeSqm ? `${formatSqm(plot.sizeSqm)} m²` : null].filter(Boolean).join(" · ")}</small>
              <b className="sq-fig">{plot.askingPrice ? money(plot.askingPrice) : plot.pricePerSqm ? `${money(plot.pricePerSqm)}/m²` : "Price on request"}</b>
            </Link>
          </li>
        ))}
        <li>
          <Link className="bf-card bf-card-all" href="/listings">
            <span>See every plot, newest first</span>
            <ArrowRight size={20} aria-hidden="true" />
          </Link>
        </li>
      </ul>
    </Reveal>
  );
}

/* ---------- Prices: one row per area, drawn to scale ---------- */

function Prices({ areas, comparedWith, chosen, onPick }) {
  const { money } = useCurrency();
  const [basis, setBasis] = useState("sqm");
  const value = (area) => (basis === "sqm" ? area.median : area.standardPlot) || 0;
  const top = Math.max(...areas.map(value)) || 1;

  return (
    <Reveal as="section" className="bf-section" id="prices" aria-labelledby="bf-prices-title">
      <div className="bf-section-head bf-section-head-row">
        <div>
          <h2 id="bf-prices-title">What land costs in each area</h2>
          <p>
            The typical asking price today, dearest first. A standard Lagos plot is {STANDARD_PLOT.sqm} m²
            ({STANDARD_PLOT.frontage} m by {STANDARD_PLOT.depth} m). Tap an area to look closer.
          </p>
        </div>
        <div className="bf-switch" role="group" aria-label="Show the price of">
          <button type="button" className={basis === "sqm" ? "is-on" : ""} aria-pressed={basis === "sqm"} onClick={() => setBasis("sqm")}>One m²</button>
          <button type="button" className={basis === "plot" ? "is-on" : ""} aria-pressed={basis === "plot"} onClick={() => setBasis("plot")}>A standard plot</button>
        </div>
      </div>
      <ol className="bf-ladder">
        {areas.map((area, index) => (
          <li key={area.id} style={{ "--i": index }}>
            <button type="button" className={area.id === chosen ? "is-on" : ""} onClick={() => onPick(area.id)}
              aria-label={`${area.name}: ${value(area) ? money(value(area)) : "too few plots to say"}, ${plots(area.count)} listed. Look closer.`}>
              <span className="bf-ladder-name">{area.name}<small>{plots(area.count)}</small></span>
              <span className="bf-track" aria-hidden="true">
                {value(area) ? <i className="bf-grow" style={{ width: `${Math.max(1.5, (value(area) / top) * 100)}%` }} /> : null}
              </span>
              <span className="bf-ladder-value">
                {value(area) ? <Glide value={value(area)} write={money} /> : <span className="bf-quiet">Too few to say</span>}
                {comparedWith && area.change !== null ? <small>{changeText(area.change)} since {shortDate(comparedWith)}</small> : null}
              </span>
              <ArrowUpRight className="bf-ladder-go" size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
    </Reveal>
  );
}

function Glide({ value, write }) {
  return <span className="sq-fig">{write(useGlide(value))}</span>;
}

function changeText(change) {
  if (change === 0) return "No change";
  return `${change > 0 ? "Up" : "Down"} ${Math.abs(change)}%`;
}

/* ---------- Budget: drag, and watch where it reaches ---------- */

function Budget({ areas }) {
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
  const shown = Math.round(useGlide(affordable, 320));

  return (
    <Reveal as="section" className="bf-section" id="budget" aria-labelledby="bf-budget-title">
      <div className="bf-section-head">
        <h2 id="bf-budget-title">What your budget buys</h2>
        <p>Drag the slider to your budget. It is counted against the full asking price of each plot.</p>
      </div>

      <div className="bf-budget">
        <div className="bf-budget-dial">
          <p className="bf-budget-amount sq-fig">{write(chosen)}</p>
          <input className="fl-range" type="range" min={0} max={stops.length - 1} step={1} value={stop}
            aria-label="Your budget" aria-valuetext={write(chosen)}
            style={{ "--fill": `${(stop / (stops.length - 1)) * 100}%` }}
            onChange={(event) => setStop(Number(event.target.value))} />
          <div className="fl-range-ends"><span>{write(stops[0])}</span><span>{write(stops.at(-1))}</span></div>
          <p className="bf-answer" aria-live="polite">
            {affordable
              ? <>Enough for <b className="sq-fig">{shown}</b> of the {total} priced plots, in {reached} {reached === 1 ? "area" : "areas"}.</>
              : <>No plot is listed at this price or less.</>}
          </p>
        </div>

        <ul className="bf-reach">
          {rows.map((row) => {
            const inner = (
              <>
                <strong>{row.name}</strong>
                <span className="bf-track" aria-hidden="true"><i className="bf-grow" style={{ width: `${row.pricedCount ? (row.within / row.pricedCount) * 100 : 0}%` }} /></span>
                <span className="bf-reach-count sq-fig">{row.within ? `${row.within} of ${row.pricedCount}` : row.from ? `from ${money(row.from)}` : "No prices"}</span>
                <em>{row.within ? <>See them <ArrowRight size={14} aria-hidden="true" /></> : null}</em>
              </>
            );
            return (
              <li key={row.id} className={row.within ? "" : "is-out"}>
                {row.within
                  ? <Link href={`/listings?location=${row.id}&budget=${chosen}`} prefetch={false} aria-label={`${row.name}: ${plots(row.within)} within ${write(chosen)}. See them.`}>{inner}</Link>
                  : <div>{inner}</div>}
              </li>
            );
          })}
        </ul>
      </div>
    </Reveal>
  );
}

/* ---------- One area, closely ---------- */

function Closer({ areas, area, onPick }) {
  const { money } = useCurrency();
  return (
    <Reveal as="section" className="bf-section" id="areas" aria-labelledby="bf-closer-title">
      <div className="bf-section-head">
        <h2 id="bf-closer-title">Area by area</h2>
        <p>Pick an area to see what is listed there.</p>
      </div>
      <div className="bf-tabs" role="tablist" aria-label="Area">
        {areas.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={item.id === area.id} className={item.id === area.id ? "is-on" : ""} onClick={() => onPick(item.id)}>
            {item.name}
          </button>
        ))}
      </div>

      {/* The key restarts the fade each time another area is picked. */}
      <div className="bf-area" role="tabpanel" key={area.id}>
        <div className="bf-area-top">
          {area.photo ? (
            <figure className="bf-area-photo">
              <img src={area.photo.src} alt={`Aerial view of ${area.photo.place}`} loading="lazy" />
              <figcaption>Area view · {area.photo.place}</figcaption>
            </figure>
          ) : null}
          <div className="bf-area-facts">
            <h3>{area.name}</h3>
            <p className="bf-quiet">{plots(area.count)} listed{area.newCount ? `, ${area.newCount} added in the last 7 days` : ""}.</p>
            <dl className="bf-facts">
              <div>
                <dt>Typical price per m²</dt>
                <dd className="sq-fig">{area.median ? money(area.median) : "Too few plots to say"}</dd>
              </div>
              {area.low && area.high ? (
                <div>
                  <dt>Most plots ask between</dt>
                  <dd className="sq-fig">{money(area.low)} and {money(area.high)}</dd>
                </div>
              ) : null}
              {area.medianSize ? (
                <div>
                  <dt>Typical plot size</dt>
                  <dd><span className="sq-fig">{formatSqm(area.medianSize)} m²</span><small>{inPlots(area.medianSize)}</small></dd>
                </div>
              ) : null}
            </dl>
            <Link className="cw-btn cw-btn-navy" href={`/listings?location=${area.id}`} prefetch={false}>
              See the {plots(area.count)} <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="bf-trio">
          {area.then ? <ThenAndNow area={area} money={money} /> : null}
          <Bars title="Title documents" note="What the seller says the land is held under. Ask to see it before you pay." rows={area.titles} total={area.count} />
          <Bars title="Plot sizes" note={`Counted in standard plots of ${STANDARD_PLOT.sqm} m².`} rows={area.sizes} total={area.count} />
        </div>
      </div>
    </Reveal>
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
    <div className="bf-bars">
      <h4>{then.year} and today, per m²</h4>
      <ul>
        <li>
          <span>{then.year} average</span>
          <span className="bf-track" aria-hidden="true"><i className="bf-grow is-soft" style={{ width: `${(then.value / top) * 100}%` }} /></span>
          <b className="sq-fig">{money(then.value)}</b>
        </li>
        <li>
          <span>Asking today</span>
          <span className="bf-track" aria-hidden="true"><i className="bf-grow" style={{ width: `${(median / top) * 100}%` }} /></span>
          <b className="sq-fig">{money(median)}</b>
        </li>
      </ul>
      <p className="bf-note">
        The {then.year} figure is an average for the whole area and today's is the middle asking price, so read the gap as a guide.
        We now record the asking price every day, and this will grow into a month-by-month record.
      </p>
    </div>
  );
}

// A short list of counts, each drawn to the same scale with its number beside it.
function Bars({ title, note, rows, total }) {
  const top = Math.max(...rows.map((row) => row.count), 1);
  return (
    <div className="bf-bars">
      <h4>{title}</h4>
      <ul>
        {rows.map((row) => (
          <li key={row.label} title={`${row.label}: ${row.count} of ${total} plots`}>
            <span>{row.label}{row.hint ? <small>{row.hint}</small> : null}</span>
            <span className="bf-track" aria-hidden="true">{row.count ? <i className={`bf-grow ${row.muted ? "is-soft" : ""}`} style={{ width: `${Math.max(2, (row.count / top) * 100)}%` }} /> : null}</span>
            <b className="sq-fig">{row.count}</b>
          </li>
        ))}
      </ul>
      <p className="bf-note">{note}</p>
    </div>
  );
}
