// Asking-price arithmetic shared by the server statistics and the listing
// pages. No database access, so it is safe to import in client components.

// A median is only shown from this many priced listings; fewer is too thin.
export const MIN_FOR_MEDIAN = 8;

// A typical price is worked out from plots listed in this many months, so that
// it says what sellers ask now and not what they asked a year ago.
export const PRICE_WINDOW_MONTHS = 5;

// The first day inside the window, as "YYYY-MM-DD".
export function priceWindowStart(today = new Date()) {
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - PRICE_WINDOW_MONTHS, today.getUTCDate()));
  return start.toISOString().slice(0, 10);
}

// The listings a typical price is taken from: those listed inside the window.
// An area with too few recent priced plots falls back to all of its plots,
// because an old figure is more use to a buyer than none.
export function listingsForPrices(listings, today = new Date()) {
  const start = priceWindowStart(today);
  const recent = listings.filter((listing) => String(listing.listedAt || "") >= start);
  return comparableRates(recent).length >= MIN_FOR_MEDIAN ? { listings: recent, recentOnly: true } : { listings, recentOnly: false };
}

// Whether a listing's price can stand beside others: a sale with a naira rate per m².
export function isComparable(listing) {
  return listing.offerType === "Sale" && listing.pricePerSqm > 0;
}

// Percent above (+) or below (-) a median asking rate, or null when either side
// is missing. A rate under a quarter or over four times the median is far more
// likely a mis-keyed size or price than a bargain, so it gets no comparison.
export function againstMedian(listing, median) {
  if (!median || !isComparable(listing)) return null;
  const ratio = listing.pricePerSqm / median;
  if (ratio < 0.25 || ratio > 4) return null;
  return Math.round((ratio - 1) * 100);
}

// "12% below the Ikoyi median", "at the Ikoyi median", or "" when there is nothing to compare.
export function againstMedianText(listing, median, areaName) {
  const diff = againstMedian(listing, median);
  if (diff === null) return "";
  if (Math.abs(diff) < 3) return `At the ${areaName} median`;
  return `${Math.abs(diff)}% ${diff > 0 ? "above" : "below"} the ${areaName} median`;
}

// The comparable rates of a set of listings, sorted, with far outliers dropped
// (Tukey's 1.5 × IQR). In this data those are mis-keyed prices, not real plots.
export function comparableRates(listings) {
  const sorted = listings.filter(isComparable).map((listing) => listing.pricePerSqm).sort((a, b) => a - b);
  if (sorted.length < 4) return sorted;
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const reach = (q3 - q1) * 1.5;
  return sorted.filter((value) => value >= q1 - reach && value <= q3 + reach);
}

// Median asking rate per m², or null when there are too few priced listings.
export function medianRate(listings) {
  const rates = comparableRates(listingsForPrices(listings).listings);
  return rates.length >= MIN_FOR_MEDIAN ? Math.round(quantile(rates, 0.5)) : null;
}

export function quantile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const position = (sorted.length - 1) * fraction;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}
