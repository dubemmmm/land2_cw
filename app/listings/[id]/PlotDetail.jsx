"use client";

import Link from "next/link";
import { useState } from "react";
import { AreaSentence, FxNote } from "./PriceSentences";
import { useCurrency } from "@/components/Currency";
import { againstMedian } from "@/lib/listingMath";
import { formatSqm, headlinePrice } from "@/lib/plot";
import { Card, Picture } from "../ListingsTemplate";

// Archivo in every width from condensed to wide: the page is set in this one family.
const FONT = "https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&display=swap";

// One plot. It leads with what a plot's own sign says: how big, how much and
// who to call. The facts and the seller's words follow, then similar plots.
export default function PlotDetail({ listing, photos, areaViews = null, agent = null, facts, area, areaCount, similar, similarBySize, base = "/listings", children }) {
  const { money } = useCurrency();
  const price = headlinePrice(listing, money);
  const offMarket = listing.listingStatus !== "Available" ? listing.listingStatus : "";
  const size = listing.sizeSqm ? `${formatSqm(listing.sizeSqm)} m²` : "";
  const where = [listing.neighborhoodName, listing.estate && listing.estate !== listing.neighborhoodName ? listing.estate : ""].filter(Boolean).join(", ");
  const digits = String(listing.agentPhone || "").replace(/\D/g, "");
  const areaLink = `${base}?location=${listing.neighborhoodId}`;
  const place = { name: listing.neighborhoodName, median: area?.median || null };

  return (
    <article className="lp">
      <link rel="stylesheet" href={FONT} precedence="default" />

      <header className="lp-head">
        <nav aria-label="Breadcrumb">
          <Link href={base}>All plots</Link>
          <span aria-hidden="true">/</span>
          <Link href={areaLink}>{listing.neighborhoodName}</Link>
        </nav>
        <h1>{listing.title}</h1>
        <p>
          {where}
          {offMarket ? <em className="ls-off">{offMarket}</em> : null}
        </p>
      </header>

      <div className="lp-top">
        <Gallery photos={photos} areaViews={areaViews} title={listing.title} size={size} />

        <aside className="lp-sign" aria-label="Price and contact">
          <p className="lp-price">
            <span>{price.value ? { Asking: "Asking price", Rent: "Rent", Quoted: "Quoted price" }[price.label] : "Asking price"}</span>
            <b>{price.value || "On request"}</b>
            {listing.askingPrice && listing.pricePerSqm ? <small>{money(listing.pricePerSqm)} per m²{size ? ` for ${size}` : ""}</small> : size ? <small>{size}</small> : null}
          </p>

          <RateScale listing={listing} area={area} />
          <p className="lp-compare"><AreaSentence listing={listing} area={area} /></p>
          <FxNote listing={listing} />

          {listing.agentName || digits ? (
            <div className="lp-call">
              <div className="lp-agent">
                {agent?.photo ? <img src={agent.photo} alt="" loading="lazy" /> : null}
                <p>
                  {digits ? "Call" : "Listed by"} <b>{listing.agentName || "CW Real Estate"}</b>
                  <span>{agent?.role || "CW Real Estate"}</span>
                </p>
              </div>
              {digits ? (
                <>
                  <a className="lp-phone" href={`tel:+${digits}`}>{listing.agentPhone}</a>
                  <a className="lp-btn" href={`https://wa.me/${digits}?text=${encodeURIComponent(`Hello, I am asking about "${listing.title}".`)}`} target="_blank" rel="noreferrer">Message on WhatsApp</a>
                </>
              ) : null}
            </div>
          ) : null}
          {listing.sourceUrl ? <a className="lp-source" href={listing.sourceUrl} target="_blank" rel="noreferrer">See this plot on cwlagos.com</a> : null}
        </aside>

        <div className="lp-body">
        <section className="lp-facts" aria-labelledby="lp-facts">
          <h2 id="lp-facts">The plot</h2>
          <dl>
            {facts.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        </section>

        {children ? (
          <section className="lp-words" aria-labelledby="lp-words">
            <h2 id="lp-words">From the seller</h2>
            {children}
          </section>
        ) : null}
        </div>
      </div>

      <section className="lp-similar" aria-labelledby="lp-similar">
        <header>
          <h2 id="lp-similar">Similar plots in {listing.neighborhoodName}</h2>
          <p>
            {similar.length
              ? similarBySize ? `The ${similar.length === 1 ? "plot" : `${similar.length} plots`} closest in size to this one. ` : "The newest plots in the same area. "
              : `This is the only plot listed in ${listing.neighborhoodName} right now. `}
            <Link href={similar.length ? areaLink : base}>
              {similar.length ? `See all ${areaCount} plots in ${listing.neighborhoodName}` : "See plots in other areas"}
            </Link>
          </p>
        </header>
        {similar.length ? (
          <ul className="ls-grid">
            {similar.map((item) => (
              <li key={item.id}><Card listing={item} place={place} base={base} /></li>
            ))}
          </ul>
        ) : null}
      </section>
    </article>
  );
}

// The plot's pictures, one at a time and never cropped. A plot with none is
// shown a view of its part of the area, with a line saying that is what it is.
// Where there is not even that, the size is lettered on a plate.
function Gallery({ photos, areaViews, title, size }) {
  const [at, setAt] = useState(0);
  const shownSet = photos.length ? photos : areaViews?.photos || [];
  if (!shownSet.length) {
    return (
      <div className="lp-gallery is-plate">
        <Picture listing={{ photo: null }} size={size} />
        <p>The seller has not added a photo or plan of this plot.</p>
      </div>
    );
  }
  const own = photos.length > 0;
  const shown = shownSet[Math.min(at, shownSet.length - 1)];
  return (
    <div className="lp-gallery">
      <a className={`lp-shot ${own ? "" : "is-view"}`} href={shown} target="_blank" rel="noreferrer" style={{ "--pic": `url(${JSON.stringify(shown)})` }} aria-label="Open this picture at full size">
        <img src={shown} alt={own ? `${title}, picture ${at + 1} of ${shownSet.length}` : `A view of ${areaViews.name}`} />
      </a>
      {own ? null : <p>A view of {areaViews.name}, not of this plot. The seller has not added a photo or plan.</p>}
      {shownSet.length > 1 ? (
        <ul className="lp-thumbs" aria-label={own ? "Pictures of this plot" : `Views of ${areaViews.name}`}>
          {shownSet.map((src, index) => (
            <li key={src}>
              <button type="button" className={index === at ? "is-on" : ""} aria-pressed={index === at} aria-label={`Show picture ${index + 1}`} onClick={() => setAt(index)}>
                <img src={src} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// Where this plot's price per m² sits in its area. The band is the middle half
// of the area's asking prices, the tick the typical one, the dot this plot.
function RateScale({ listing, area }) {
  const { money } = useCurrency();
  if (!area?.median || !area.low || !area.high || againstMedian(listing, area.median) === null) return null;
  const rate = listing.pricePerSqm;
  const from = Math.min(rate, area.low) * 0.8;
  const to = Math.max(rate, area.high) * 1.15;
  const at = (value) => `${(((value - from) / (to - from)) * 100).toFixed(1)}%`;
  return (
    <figure className="lp-scale">
      <div className="lp-scale-track" role="img" aria-label={`This plot asks ${money(rate)} per m². Half of the priced plots in ${listing.neighborhoodName} ask between ${money(area.low)} and ${money(area.high)} per m².`}>
        <i className="lp-scale-band" style={{ left: at(area.low), right: `calc(100% - ${at(area.high)})` }} />
        <i className="lp-scale-mid" style={{ left: at(area.median) }} />
        <i className={`lp-scale-dot ${rate < area.median * 0.97 ? "is-below" : ""}`} style={{ left: at(rate) }} />
      </div>
      <figcaption>
        Half of {listing.neighborhoodName}'s priced plots ask between {money(area.low)} and {money(area.high)} per m², the shaded band. The dot is this plot.
      </figcaption>
    </figure>
  );
}
