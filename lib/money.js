// Showing naira figures in naira or in US dollars. Every price in the app is
// held in naira; the visitor's choice only changes how it is written.
// No database access: safe in the browser.

export const CURRENCY_COOKIE = "sqm_currency";

export function formatNaira(value) {
  const n = Number(value) || 0;
  if (!n) return "—";
  if (n >= 1e12) return `₦${trim(n / 1e12, 2)}T`;
  if (n >= 1e9) return `₦${trim(n / 1e9, 2)}B`;
  if (n >= 1e6) return `₦${trim(n / 1e6, n >= 1e7 ? 0 : 1)}M`;
  if (n >= 1e3) return `₦${Math.round(n / 1e3)}K`;
  return `₦${Math.round(n)}`;
}

// Dollars keep more digits than naira: $1,130 per m² reads better than $1K.
export function formatUsd(value) {
  const n = Number(value) || 0;
  if (!n) return "—";
  if (n >= 1e12) return `$${trim(n / 1e12, 2)}T`;
  if (n >= 1e9) return `$${trim(n / 1e9, 2)}B`;
  if (n >= 1e6) return `$${trim(n / 1e6, n >= 1e7 ? 1 : 2)}M`;
  if (n >= 1e4) return `$${Math.round(n / 1e3)}K`;
  return `$${new Intl.NumberFormat("en-US").format(Math.round(n))}`;
}

// A naira amount written in the chosen currency.
export function formatMoney(naira, currency = "NGN", rate = 0) {
  if (currency === "USD" && rate > 0) return formatUsd((Number(naira) || 0) / rate);
  return formatNaira(naira);
}

// Naira figures inside a sentence or label that was written elsewhere
// ("₦1.2M/sqm est.") rewritten in dollars. Other text is left alone.
export function relabel(text, currency = "NGN", rate = 0) {
  if (currency !== "USD" || !(rate > 0) || text == null) return text;
  return String(text).replace(/₦\s?(\d[\d,]*(?:\.\d+)?)\s?([KMB])?(?![A-Za-z])/g, (whole, digits, scale) => {
    const amount = Number(digits.replace(/,/g, "")) * ({ K: 1e3, M: 1e6, B: 1e9 }[scale] || 1);
    return amount > 0 ? formatUsd(amount / rate) : whole;
  });
}

function trim(value, digits) {
  return Number(value.toFixed(digits));
}
