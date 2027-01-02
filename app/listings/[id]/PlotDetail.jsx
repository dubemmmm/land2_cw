"use client";

import Link from "next/link";
import { Mail, Phone } from "lucide-react";
import { useState } from "react";
import { AreaSentence, FxNote } from "./PriceSentences";
import AerialView from "@/components/AerialView";
import EnquiryForm from "@/components/EnquiryForm";
import { useCurrency } from "@/components/Currency";
import { AERIAL_CREDIT, hasAerial, hasAerialPart } from "@/lib/aerial";
import { againstMedian } from "@/lib/listingMath";
import { formatSqm, headlinePrice } from "@/lib/plot";
import { Card, Picture } from "../ListingsTemplate";

// Archivo in every width from condensed to wide: the page is set in this one family.
const FONT = "https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&display=swap";

// One plot. It leads with what a plot's own sign says: how big, how much and
// who to call. The facts and the seller's words follow, then similar plots.
export default function PlotDetail({ listing, photos, cards = [], areaViews = null, agent = null, facts, area, areaCount, similar, similarBySize, base = "/listings", children }) {
  const { money } = useCurrency();
  const price = headlinePrice(listing, money);
  const offMarket = listing.listingStatus !== "Available" ? listing.listingStatus : "";
  const size = listing.sizeSqm ? `${formatSqm(listing.sizeSqm)} m²` : "";
  const where = [listing.neighborhoodName, listing.estate && listing.estate !== listing.neighborhoodName ? listing.estate : ""].filter(Boolean).join(", ");
  const digits = String(listing.agentPhone || "").replace(/\D/g, "");
  const areaLink = `${base}?location=${listing.neighborhoodId}`;
  const place = { name: listing.neighborhoodName, median: area?.median || null };
  const askUs = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(`Hello, I am asking about "${listing.title}". Could you send photos and the exact location?`)}` : "";

  return (
    <article className="lp">
      <link rel="stylesheet" href={FONT} precedence="default" />

      <header className="lp-head" data-mo="rise">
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
        <Gallery photos={photos} cards={cards} areaViews={areaViews} listing={listing} size={size} askUs={askUs} />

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
              <h2 className="lp-call-title">Contact agent</h2>
              {agent?.photo ? (
                // The agent's profile, as on cwlagos.com: their portrait with name and contact details over it.
                <div className="lp-profile">
                  <img src={agent.photo} alt={`${agent.name}, ${agent.role || "CW Real Estate"}`} loading="lazy" />
                  <div className="lp-profile-text">
                    <b>{agent.name}</b>
                    <span>{agent.role || "CW Real Estate"}</span>
                    <ul>
                      {digits ? <li><a href={`tel:+${digits}`}><Phone size={16} aria-hidden="true" />{listing.agentPhone}</a></li> : null}
                      {agent.email ? <li><a href={`mailto:${agent.email}?subject=${encodeURIComponent(listing.title)}`}><Mail size={16} aria-hidden="true" />{agent.email}</a></li> : null}
                    </ul>
                  </div>
                </div>
              ) : (
                <>
                  <div className="lp-agent">
                    <p>
                      {digits ? "Call" : "Listed by"} <b>{listing.agentName || "CW Real Estate"}</b>
                      <span>{agent?.role || "CW Real Estate"}</span>
                    </p>
                  </div>
                  {digits ? <a className="lp-phone" href={`tel:+${digits}`}>{listing.agentPhone}</a> : null}
                </>
              )}
              {digits ? <a className="lp-btn" href={`https://wa.me/${digits}?text=${encodeURIComponent(`Hello, I am asking about "${listing.title}".`)}`} target="_blank" rel="noreferrer">Message on WhatsApp</a> : null}
              {base === "/listings" ? <a className="lp-ask" href="#enquire">Or send us an enquiry</a> : null}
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

      {base === "/listings" ? <EnquiryForm listingId={listing.id} title={listing.title} /> : null}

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
          <ul className="ls-grid" data-mo-group="">
            {similar.map((item) => (
              <li key={item.id}><Card listing={item} place={place} base={base} /></li>
            ))}
          </ul>
        ) : null}
      </section>
    </article>
  );
}

// The plot's pictures, one at a time and never cropped, with its listing card
// (the Airtable thumbnail) after them. A plot with no photo is shown its area
// from above, with the boundary marked and its size drawn to scale, then its
// listing card and any views CW has of that part of the area, each with a line
// saying what it is. Where there is not even that, the size is lettered on a plate.
function Gallery({ photos, cards, areaViews, listing, size, askUs }) {
  const [at, setAt] = useState(0);
  const own = photos.length > 0;
  const aerial = !own && hasAerial(listing.neighborhoodId);
  const listingCards = cards.map((src) => ({ src, card: true }));
  const items = own
    ? [...photos.map((src) => ({ src, own: true })), ...listingCards]
    : [...(aerial ? [{ aerial: true }] : []), ...listingCards, ...(areaViews?.photos || []).map((src) => ({ src }))];
  if (!items.length) {
    return (
      <div className="lp-gallery is-plate">
        <Picture listing={{ photo: null }} size={size} />
        <p>The seller has not added a photo or plan of this plot.</p>
      </div>
    );
  }
  const shown = items[Math.min(at, items.length - 1)];
  const from = { areaId: listing.neighborhoodId, areaName: listing.neighborhoodName, estate: listing.estate };
  const ask = askUs ? <a href={askUs} target="_blank" rel="noreferrer">Reach out to us</a> : "Reach out to us";
  return (
    <div className="lp-gallery">
      {shown.aerial ? (
        <div className="lp-shot is-aerial">
          <AerialView {...from} sizeSqm={listing.sizeSqm} variant="page" />
        </div>
      ) : (
        <a className={`lp-shot ${shown.own || shown.card ? "" : "is-view"}`} href={shown.src} target="_blank" rel="noreferrer" style={{ "--pic": `url(${JSON.stringify(shown.src)})` }} aria-label="Open this picture at full size">
          <img src={shown.src} alt={shown.own ? `${listing.title}, picture ${at + 1} of ${items.length}` : shown.card ? `The listing card for ${listing.title}` : `A view of ${areaViews.name}`} />
        </a>
      )}
      {shown.aerial ? (
        <p>
          This is {listing.neighborhoodName} from above, not a photo of the plot.
          {hasAerialPart(listing.neighborhoodId, listing.estate)
            ? ` The plot is somewhere in ${listing.estate}, the part marked with the solid white line.`
            : " The plot is somewhere inside the white line."}
          {listing.sizeSqm ? " The small picture shows its size to scale on a street in the area, not where it is." : ""}
          {" "}{ask} for more information. <small>{AERIAL_CREDIT}.</small>
        </p>
      ) : shown.own ? null : shown.card ? (
        <p>The listing card for this plot, not a photo of it.{own ? "" : <> {ask} for more information.</>}</p>
      ) : (
        <p>A view of {areaViews.name}, not of this plot. {ask} for more information.</p>
      )}
      {items.length > 1 ? (
        <ul className="lp-thumbs" aria-label={own ? "Pictures of this plot" : `Views of ${listing.neighborhoodName}`}>
          {items.map((item, index) => (
            <li key={item.src || "aerial"}>
              <button type="button" className={index === at ? "is-on" : ""} aria-pressed={index === at} aria-label={item.aerial ? `Show ${listing.neighborhoodName} from above` : `Show picture ${index + 1}`} onClick={() => setAt(index)}>
                {item.aerial ? <AerialView {...from} variant="thumb" /> : <img src={item.src} alt="" loading="lazy" />}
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
