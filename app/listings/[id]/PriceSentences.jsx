"use client";

import { rateText, useCurrency } from "@/components/Currency";
import { againstMedian } from "@/lib/listingMath";
import { formatDate } from "@/lib/metrics";
import { formatSqm, headlinePrice, quotedPrice } from "@/lib/plot";

// The sentences about a plot's price, in the visitor's currency.

export function PriceSentence({ listing }) {
  const { money } = useCurrency();
  const price = headlinePrice(listing, money);
  const size = listing.sizeSqm ? <>{formatSqm(listing.sizeSqm)} m² </> : null;
  const place = <>in {listing.neighborhoodName}</>;
  if (!price.value) return <>This {size}plot {place} has no price on the listing.</>;
  if (listing.offerType === "Lease") {
    return <>This {size}plot {place} is offered on lease at <b className="sq-fig">{price.value}</b>.</>;
  }
  if (listing.priceBasis === "unknown") {
    return <>This {size}plot {place} is quoted at <b className="sq-fig">{price.value}</b>, without saying whether that is for the whole plot or per m².</>;
  }
  const venture = listing.offerType === "Joint venture";
  return (
    <>
      This {size}plot {place} is {venture ? "offered as a joint venture, valued at" : "offered at"} <b className="sq-fig">{price.value}</b>
      {listing.askingPrice && listing.pricePerSqm ? <>, or <b className="sq-fig">{money(listing.pricePerSqm)} per m²</b></> : null}.
    </>
  );
}

export function AreaSentence({ listing, area }) {
  const { money } = useCurrency();
  if (!area?.median) {
    return area?.count
      ? <>There are too few priced listings in {listing.neighborhoodName} to give a median asking price.</>
      : null;
  }
  const recent = area.recentMonths ? ` from the last ${area.recentMonths} months` : "";
  const basis = <>the median asking price of {money(area.median)} per m² across {area.pricedCount} {listing.neighborhoodName} listings{recent}</>;
  const diff = againstMedian(listing, area.median);
  if (diff === null) {
    return <>For comparison, the median asking price across {area.pricedCount} {listing.neighborhoodName} listings for sale{recent} is {money(area.median)} per m².</>;
  }
  if (Math.abs(diff) < 3) return <>That is in line with {basis}.</>;
  return <>That is {Math.abs(diff)}% {diff > 0 ? "above" : "below"} {basis}.</>;
}

// Says which figures were converted, and at what rate. Nothing when none were.
export function FxNote({ listing }) {
  const { currency, rate, asOf } = useCurrency();
  const inDollars = currency === "USD" && rate > 0;
  const credit = <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Rates by Exchange Rate API</a>;
  if (listing.converted && !inDollars) {
    return (
      <p className="focus-note listing-detail-note">
        The seller lists this at {quotedPrice(listing)}. Naira figures use {rateText(listing.fxRate)}
        {listing.fxAsOf ? `, the published rate of ${formatDate(listing.fxAsOf)}` : ""}, and move with the exchange rate. {credit}.
      </p>
    );
  }
  if (inDollars && listing.priceCurrency !== "USD" && listing.priceAmount) {
    return (
      <p className="focus-note listing-detail-note">
        The seller lists this at {quotedPrice(listing)}. Dollar figures use {rateText(rate)}
        {asOf ? `, the published rate of ${formatDate(asOf)}` : ""}, and move with the exchange rate. {credit}.
      </p>
    );
  }
  return null;
}
