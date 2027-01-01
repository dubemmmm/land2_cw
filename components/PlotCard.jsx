"use client";

import Link from "next/link";
import { MapPin } from "lucide-react";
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
  const content = (
    <>
      {/* The plot's own image is a 3:2 card with its own lettering: shown whole, nothing over it. */}
      <div className={`sq-plotcard-drawing has-photo ${own ? "is-own" : ""}`}>
        {own ? <img className="sq-plotcard-photo" src={own} alt="" loading="lazy" /> : null}
        {aerial ? <AerialView areaId={listing.neighborhoodId} areaName={listing.neighborhoodName} estate={listing.estate} sizeSqm={listing.sizeSqm} bare /> : null}
        {area ? <img className="sq-plotcard-photo" src={area.src} alt="" loading="lazy" title={`Photo: ${area.credit}, ${area.license}`} /> : null}
        {flag && !own ? <span className={`listing-status ${flag.toLowerCase().replace(/\s+/g, "-")}`}>{flag}</span> : null}
        {listing.titleDocument && !own ? <span className="sq-stamp">{listing.titleDocument}</span> : null}
        {aerial ? <span className="sq-plotcard-cap">{listing.neighborhoodName} from above, not the plot</span> : null}
        {area ? <span className="sq-plotcard-cap">Area view · {area.place}</span> : null}
        {badge}
      </div>
      <div className="sq-plotcard-body">
        <h3>{listing.title}</h3>
        <p><MapPin size={13} aria-hidden="true" />{[listing.neighborhoodName, listing.estate, listing.landUse, own ? listing.titleDocument : "", own ? flag : ""].filter(Boolean).join(" · ")}</p>
        <dl>
          <div><dt>Area</dt><dd className="sq-fig">{listing.sizeSqm ? `${formatSqm(listing.sizeSqm)} m²` : "—"}</dd></div>
          <div><dt>Per m²</dt><dd className="sq-fig">{money(listing.pricePerSqm)}</dd></div>
          <div><dt>{price.label}</dt><dd className="sq-fig">{price.value || "—"}</dd></div>
        </dl>
        {note ? <p className="sq-plotcard-note">{note}</p> : null}
      </div>
    </>
  );
  return href
    // No prefetch: a page of cards would otherwise render two dozen listing pages on the server.
    ? <Link className="sq-sheet sq-plotcard" href={href} prefetch={false}>{content}</Link>
    : <article className="sq-sheet sq-plotcard">{content}</article>;
}
