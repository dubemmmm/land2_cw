import Link from "next/link";
import { ArrowRight, ArrowUpRight, Plus } from "lucide-react";
import SiteNav from "@/components/SiteNav";
import SiteFooter from "@/components/SiteFooter";
import SqmCartogram from "@/components/SqmCartogram";
import BudgetScale from "@/components/BudgetScale";
import PlotCard from "@/components/PlotCard";
import ConfidenceLegend from "@/components/ConfidenceLegend";
import { Money, Relabel } from "@/components/Currency";
import Distribution from "@/components/Distribution";
import { getListingStats } from "@/lib/listingStats";
import { getLandListings } from "@/lib/listingStore";
import { getNeighborhoods } from "@/lib/neighborhoodStore";
import { confidenceLegend, confidenceLevel, confidencePattern, confidenceScore } from "@/lib/metrics";
import { areaPhoto, photo, photoCredits } from "@/lib/photos";
import { layoutCartogram, priceBasisLabel } from "@/lib/plot";
import { loadMarket } from "@/lib/landBible";
import { Scrub, Words } from "@/components/MotionText";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const [neighborhoods, listings, stats, marketData] = await Promise.all([
    getNeighborhoods(),
    getLandListings({ summary: true }),
    getListingStats(),
    loadMarket()
  ]);
  const listingStats = stats.all;
  const inventory = marketData.inventory();
  const estates = inventory.estates || [];
  const marketProfiles = neighborhoods
    .map((neighborhood) => ({ neighborhood, market: marketData.profile(neighborhood.id) }))
    .filter((item) => item.market);
  const featuredListings = listings
    .filter((listing) => listing.listingStatus === "Available")
    .slice(0, 4);
  const landUseDistribution = countBy(estates, (estate) => normalizeUse(estate.primary_use));
  const developmentDistribution = countBy(estates, (estate) => /built/i.test(estate.status || "") ? "Fully built" : "Developing");
  const priced = buildPricedLocations(marketProfiles);
  const cartogram = layoutCartogram(priced);
  const heroPhoto = photo("ikoyi", 1920);
  const lagosPhotos = [photo("victoriaIsland"), photo("bridgeNight")];
  const closePhoto = photo("farmland", 1920);
  const locationRows = marketProfiles
    .filter((item) => item.market.priceValue)
    .map(({ neighborhood, market }) => {
      const score = confidenceScore(neighborhood);
      return {
        id: neighborhood.id,
        name: neighborhood.name,
        area: neighborhood.jurisdiction || market.lga || "Lagos",
        href: `/locations/${neighborhood.id}`,
        photo: areaPhoto(neighborhood.id)?.src || null,
        price: cleanPriceLabel(market.priceLabel).replace("/m² est.", "").replace("/m²", ""),
        // Naira prices are converted from the figure itself, not from its rounded label.
        naira: market.trendCurrency !== "USD" ? market.priceValue : 0,
        basis: priceBasisLabel(market),
        estates: market.estateSummary?.total ?? "—",
        score,
        level: confidenceLevel(score),
        pattern: confidencePattern(score)
      };
    });
  const indexYear = marketProfiles[0]?.market.currentYear || new Date().getFullYear();

  const avgPrice = average(priced.map((item) => item.priceValue));
  const priciest = priced.reduce((best, item) => (!best || item.priceValue > best.priceValue ? item : best), null);
  const cheapest = priced.reduce((best, item) => (!best || item.priceValue < best.priceValue ? item : best), null);
  const developing = estates.filter((estate) => /develop/i.test(estate.status || "")).length;

  const landUses = listingStats.byUse.map((entry) => entry.label).filter((label) => label && label !== "Not stated");
  const figures = [
    { value: neighborhoods.length, label: "Neighbourhoods priced" },
    { value: estates.length, label: "Estates tracked" },
    { value: listings.length, label: "Plots listed" },
    { value: avgPrice ? <Money value={avgPrice} /> : "—", label: "Average price per m²" }
  ];

  return (
    <main className="landing-page hm">
      <SiteNav overlay />

      {/* Hero: the photograph fills the screen; the search sits on it. */}
      <section className="hm-hero" data-mo-scrub="">
        <img className="hm-hero-photo mo-drift" src={heroPhoto.src} alt="" />
        <div className="cw-container hm-hero-in">
          <div className="hm-hero-copy">
            <h1 data-mo="words" style={{ "--mo-d": "150ms" }}><Words text="Know what Lagos land is worth before you buy it." /></h1>
            <p data-mo="rise" style={{ "--mo-d": "650ms" }}>
              The price of a square metre across {neighborhoods.length} neighbourhoods and {estates.length} estates,
              how reliable each figure is, and the plots open for review.
            </p>
          </div>
          <form className="hm-search" action="/listings" method="get" data-mo="rise" style={{ "--mo-d": "800ms" }}>
            <label>
              <span>Neighbourhood</span>
              <select name="location" defaultValue="">
                <option value="">All of Lagos</option>
                {neighborhoods.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label>
              <span>Land use</span>
              <select name="use" defaultValue="">
                <option value="">Any use</option>
                {landUses.map((label) => <option key={label} value={label}>{label}</option>)}
              </select>
            </label>
            <button className="cw-btn cw-btn-white" type="submit">Find plots <ArrowRight size={16} /></button>
          </form>
          <dl className="hm-figures" data-mo-group="">
            {figures.map((item) => (
              <div key={item.label}>
                <dd className="sq-fig">{item.value}</dd>
                <dt>{item.label}</dt>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* The market in one sentence. */}
      {priciest && cheapest ? (
        <section className="hm-lede">
          <div className="cw-container">
            <Scrub className="hm-statement">
              Across the locations we track, land averages <b><Money value={avgPrice} /> per m²</b>.{" "}
              <Link href={priciest.href}>{priciest.name}</Link> is the most expensive at <Money value={priciest.priceValue} />, and{" "}
              <Link href={cheapest.href}>{cheapest.name}</Link> is the lowest at <Money value={cheapest.priceValue} />.{" "}
              {developing} of {estates.length} estates are still being built out.
            </Scrub>
          </div>
        </section>
      ) : null}

      {/* Neighbourhoods as photographs, each carrying its price. */}
      <section className="hm-areas" id="prices">
        <div className="cw-container">
          <div className="hm-head" data-mo="rise">
            <h2 className="cw-h2">Prices by neighbourhood</h2>
            <p>The price of one square metre in each place, {indexYear}. Open one for its estates, trend and risks.</p>
            <Link className="cw-link" href="/map">See them on the map <ArrowRight size={15} /></Link>
          </div>
          <ul className="hm-tiles" data-mo-group="">
            {locationRows.map((row) => (
              <li key={row.id}>
                <Link className="hm-tile" href={row.href}>
                  {row.photo ? <img src={row.photo} alt="" loading="lazy" /> : null}
                  <span className="hm-tile-conf"><i className={`sq-pat sq-pat-${row.pattern}`} aria-hidden="true" />{row.level}{row.score ? ` ${row.score}` : ""}</span>
                  <span className="hm-tile-go" aria-hidden="true"><ArrowUpRight size={18} /></span>
                  <span className="hm-tile-body">
                    <strong>{row.name}</strong>
                    <small>{row.estates} {row.estates === 1 ? "estate" : "estates"} tracked</small>
                    <em className="sq-fig">{row.naira ? <Money value={row.naira} /> : <Relabel>{row.price}</Relabel>}<i> per m²</i></em>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="hm-note" data-mo="fade">{locationRows[0]?.basis ? `Prices are each a ${locationRows[0].basis}. ` : ""}The mark on each picture is how sure we are of the figure.</p>
        </div>
      </section>

      {priced.length ? (
        <section className="hm-budget" id="budget">
          <div className="cw-container" data-mo-group="">
            <h2 className="cw-h2">How much land does your budget buy?</h2>
            <p className="land-sub">
              Drag the slider. Each line is a location: the further right you go, the more land the budget buys
              there at today&rsquo;s price per m². The dashed line marks one standard 648 m² Lagos plot.
            </p>
            <BudgetScale items={priced} />
          </div>
        </section>
      ) : null}

      {/* Plots: the heading stays put while the cards scroll past it. */}
      <section className="hm-plots" id="plots">
        <div className="cw-container hm-plots-in">
          <div className="hm-plots-side">
            <h2 className="cw-h2" data-mo="rise">Newest plots on the market</h2>
            <p data-mo="rise">Each with its size, use, asking price and the title document where the listing states one.</p>
            <dl data-mo="rise">
              <div><dd className="sq-fig">{listings.length}</dd><dt>Plots listed</dt></div>
              {listingStats.median ? <div><dd className="sq-fig"><Money value={listingStats.median} /></dd><dt>Median asking price per m²</dt></div> : null}
            </dl>
            <Link className="cw-btn cw-btn-accent" href="/listings" data-mo="rise">See all {listings.length} plots <ArrowRight size={16} /></Link>
          </div>
          {featuredListings.length ? (
            <div className="hm-plots-grid" data-mo-group="">
              {featuredListings.map((listing) => (
                <PlotCard listing={listing} key={listing.id} />
              ))}
            </div>
          ) : (
            <p className="sq-sheet land-empty">No plots are marked available right now. New listings appear here as soon as they are published.</p>
          )}
        </div>
        {listingStats.count ? (
          <div className="cw-container land-dists">
            <Distribution title="What the listed land can be used for" total={listingStats.count} unit="listings" entries={listingStats.byUse} />
            <Distribution title="How big the listed plots are" total={listingStats.bySize.reduce((sum, band) => sum + band.count, 0)} unit="with a size" entries={listingStats.bySize} />
          </div>
        ) : null}
      </section>

      {/* Confidence: the one dark sheet, with the drawing on it. */}
      <section className="hm-method" id="method">
        <div className="cw-container hm-method-in">
          <div data-mo-group="">
            <h2>We tell you how sure each figure is</h2>
            <p>
              A price is only as good as its sources. Every location carries a confidence score from 0 to 100,
              and you will see it marked the same way wherever a price appears.
            </p>
            <ul className="hm-key" data-mo-group="">
              {confidenceLegend.map((item) => (
                <li key={item.pattern}>
                  <i className={`sq-pat sq-pat-${item.pattern}`} aria-hidden="true" />
                  <strong>{item.level}</strong>
                  <span>{item.meaning}</span>
                  <em className="sq-fig">{item.range}</em>
                </li>
              ))}
            </ul>
          </div>
          {cartogram.squares.length ? (
            <div className="hm-drawing" data-mo="rise">
              <div className="land-hero-drawing-head">
                <p>Price per m², {indexYear}. Bigger square, higher price.</p>
                <ConfidenceLegend onNavy />
              </div>
              <SqmCartogram layout={cartogram} />
            </div>
          ) : null}
        </div>
      </section>

      {/* From a price to a plot. */}
      <section className="hm-steps">
        <div className="cw-container">
          <h2 className="cw-h2" data-mo="rise">From a price to a plot, in three steps</h2>
          <ol data-mo-group="">
            {steps.map((step, index) => (
              <li key={step.title}>
                <span className="hm-step-no" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
                <Link className="cw-link" href={step.href}>{step.link} <ArrowRight size={15} /></Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="hm-lagos" id="why-lagos">
        <div className="cw-container hm-lagos-in">
          <div className="hm-lagos-copy" data-mo-group="">
            <h2 className="cw-h2">Why Lagos land holds its value</h2>
            <p>
              Demand for land near work, ports and transport stays high while supply in prime areas is fixed.
            </p>
            <p>
              That pressure does not make every plot a good one. Title quality, road access, drainage, flood risk
              and estate rules still decide whether land keeps its value, which is why Squaremeter shows those
              checks next to the price.
            </p>
            <Link className="cw-link" href="/map">Explore the map <ArrowRight size={15} /></Link>
          </div>
          <div className="land-lagos-photos">
            {lagosPhotos.slice(0, 2).map((item, index) => (
              <figure key={item.place}>
                <span className="mo-frame" data-mo="wipe" style={{ "--mo-d": `${index * 180}ms` }}><img src={item.src} alt={item.place} loading="lazy" /></span>
                <figcaption>{item.place}</figcaption>
              </figure>
            ))}
          </div>
        </div>
        <div className="cw-container"><dl className="hm-lagos-figs" data-mo-group="">
          {lagosFigures.map((item) => (
            <div key={item.label}>
              <dd className="sq-fig">{item.value}</dd>
              <dt>{item.label}</dt>
            </div>
          ))}
        </dl></div>
      </section>

      <section className="hm-faq" id="questions">
        <div className="cw-container hm-faq-in">
          <div className="hm-faq-side" data-mo-group="">
            <h2 className="cw-h2">Questions buyers ask first</h2>
            <p>How the figures are made, and what the pictures do and do not show.</p>
          </div>
          <div className="hm-faq-list" data-mo-group="">
            {questions.map((item) => (
              <details key={item.q}>
                <summary>{item.q}<Plus size={18} aria-hidden="true" /></summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="hm-close" data-mo-scrub="">
        <img className="hm-close-photo mo-drift" src={closePhoto.src} alt="" loading="lazy" />
        <div className="cw-container">
          <h2 data-mo="words"><Words text="Start with a plot, then check the ground around it." /></h2>
          <div className="land-actions" data-mo="rise" style={{ "--mo-d": "500ms" }}>
            <Link className="cw-btn cw-btn-white" href="/listings">Browse plots <ArrowRight size={16} /></Link>
            <Link className="cw-btn cw-btn-ghost" href="/map">Open the map</Link>
          </div>
        </div>
      </section>

      <SiteFooter note={`Area photos from Wikimedia Commons, Unsplash and Pexels. ${photoCredits}`} />
    </main>
  );
}


function buildPricedLocations(marketProfiles) {
  return marketProfiles
    .filter((item) => Number(item.market.priceValue) > 0 && item.market.trendCurrency !== "USD")
    .map(({ neighborhood, market }) => {
      const score = confidenceScore(neighborhood);
      const center = neighborhood.geometry?.center || [];
      return {
        id: neighborhood.id,
        name: neighborhood.name,
        href: `/locations/${neighborhood.id}`,
        priceValue: market.priceValue,
        priceLabel: cleanPriceLabel(market.priceLabel),
        basisLabel: priceBasisLabel(market),
        confidence: score,
        confidenceLevel: confidenceLevel(score),
        pattern: confidencePattern(score),
        photo: areaPhoto(neighborhood.id, neighborhood.id === "banana-island" ? 1920 : 960)?.src || null,
        lat: Number(center[0]),
        lng: Number(center[1])
      };
    });
}

function cleanPriceLabel(value = "") {
  return String(value || "").replace("/sqm est.", "/m² est.").replace("/sqm", "/m²");
}

function countBy(items, getLabel) {
  const map = new Map();
  items.forEach((item) => {
    const label = getLabel(item) || "Other";
    map.set(label, (map.get(label) || 0) + 1);
  });
  return Array.from(map, ([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
}

function normalizeUse(value = "") {
  if (/residential/i.test(value)) return "Mostly residential";
  if (/mixed use development/i.test(value)) return "Mixed use development";
  if (/mixed/i.test(value)) return "Mixed use";
  return value || "Other";
}

function average(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

const steps = [
  { title: "Compare the price per m²", text: "See what a square metre costs in each neighbourhood, and how sure we are of each figure, before you look at a single plot.", href: "/#prices", link: "Prices by neighbourhood" },
  { title: "Pick a plot with its papers", text: "Browse plots with size, use, asking price and the title document where the listing states one, and see how each price sits against its area.", href: "/listings", link: "Plots for sale" },
  { title: "Check the risks before you commit", text: "See planning constraints, approval history and the documents to request, so an attractive plot is checked against practical risk.", href: "/map", link: "Open the map" }
];

const lagosFigures = [
  { value: "5,000", label: "People per square kilometre, about" },
  { value: "86", label: "New residents every hour, roughly" },
  { value: "25%+", label: "Of Nigeria’s GDP" },
  { value: "200+", label: "Financial institutions" }
];

const questions = [
  { q: "Where do the prices come from?", a: "Each price per m² comes from sellers’ asking prices on plots listed now and from tracked market data. They are asking prices and estimates, and may differ from the final sale price." },
  { q: "What does the confidence mark mean?", a: "Every location carries a score from 0 to 100 for how well its price is supported. High means it is verified against several sources, medium means it is estimated from partial records, and low means the data is thin." },
  { q: "Why do some plots show a picture from above instead of a photo?", a: "When a listing has no photos of its own, we show its area from above with the boundary marked and the plot’s size drawn to scale. It is not a photo of the plot and does not show where the plot is." },
  { q: "Can I see prices in dollars?", a: "Yes. Use the Naira and USD switch at the top of the page. Dollar prices are converted at the day’s exchange rate." },
  { q: "Is this legal, survey or valuation advice?", a: "No. Squaremeter gives you prices and checks to start from. Confirm the title, survey and value with your own professionals before you pay for land." }
];
