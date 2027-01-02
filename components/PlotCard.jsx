"use client";

import Link from "next/link";
import AerialView from "@/components/AerialView";
import { hasAerial } from "@/lib/aerial";
import { areaPhoto, photo } from "@/lib/photos";
import { useCurrency } from "@/components/Currency";
import { formatSqm, headlinePrice, realPhoto } from "@/lib/plot";

// A listing card: photo (the listing's own, else its area from above with the
// boundary marked, else a stand-in area view), then the figures.
// `note` is one line under the figures, e.g. how the price sits against the area median.
export default function PlotCard({ listing, href = `/listings/${listing.id}`, badge, note }) {
  const own = realPhoto(listing.photos);
  const aerial = !own && hasAerial(listing.neighborhoodId);
  const area = own || aerial ? null : areaPhoto(listing.neighborhoodId) || photo("skyline");
  const { money } = useCurrency();
  const price = headlinePrice(listing, money);
  // Nearly every plot is an available sale, so only the exceptions are flagged.
  const flag = listing.listingStatus && listing.listingStatus !== "Available"
    ? listing.listingStatus
    : listing.offerType && listing.offerType !== "Sale" ? listing.offerType : "";
  const rate = listing.askingPrice && listing.pricePerSqm ? `${money(listing.pricePerSqm)} per m²` : "";
  const where = [listing.neighborhoodName, listing.estate && listing.estate !== listing.neighborhoodName ? listing.estate : ""].filter(Boolean).join(", ");
  // The same card as on the listings page (Card in app/listings/ListingsTemplate.jsx):
  // every row a fixed height, so a row of cards lines up.
  const content = (
    <>
      <div className="sq-plotcard-drawing has-photo">
        {own ? <img className="sq-plotcard-photo" src={own} alt="" loading="lazy" /> : null}
        {aerial ? <AerialView areaId={listing.neighborhoodId} areaName={listing.neighborhoodName} estate={listing.estate} sizeSqm={listing.sizeSqm} bare /> : null}
        {area ? <img className="sq-plotcard-photo" src={area.src} alt="" loading="lazy" title={`Photo: ${area.credit}, ${area.license}`} /> : null}
        {flag || listing.titleDocument ? (
          <span className="ls-pills">
            {flag ? <em className="ls-pill is-off">{flag}</em> : null}
            {listing.titleDocument ? <em className="ls-pill">{listing.titleDocument}</em> : null}
          </span>
        ) : null}
        {aerial ? <span className="sq-plotcard-cap">{listing.neighborhoodName} from above, not the plot</span> : null}
        {area ? <span className="sq-plotcard-cap">Area view, {area.place}</span> : null}
        {badge}
      </div>
      <div className="sq-plotcard-body">
        <span className="ls-c-where">{where}</span>
        <h3 className="ls-c-title">{listing.title}</h3>
        <span className="ls-c-price">
          <b>{price.value || "Price on request"}</b>
          <small>{rate}</small>
        </span>
        <span className="ls-c-sub">{[listing.sizeSqm ? `${formatSqm(listing.sizeSqm)} m²` : "Size not stated", listing.landUse].filter(Boolean).join(", ")}</span>
        <span className="ls-c-note">{note || "\u00a0"}</span>
      </div>
    </>
  );
  return href
    // No prefetch: a page of cards would otherwise render two dozen listing pages on the server.
    ? <Link className="sq-plotcard" href={href} prefetch={false}>{content}</Link>
    : <article className="sq-plotcard">{content}</article>;
}
