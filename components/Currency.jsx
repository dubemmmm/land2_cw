"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { CURRENCY_COOKIE, formatMoney, formatNaira, relabel } from "@/lib/money";
import { headlinePrice } from "@/lib/plot";

// The visitor's choice of naira or dollars, remembered in a cookie so the
// server writes the first page in the right currency.
const fallback = { currency: "NGN", rate: 0, asOf: null, setCurrency() {}, money: formatNaira, relabel: (text) => text };
const CurrencyContext = createContext(fallback);

export function CurrencyProvider({ initial = "NGN", rate = 0, asOf = null, children }) {
  const usable = rate > 0;
  const [currency, setChoice] = useState(usable && initial === "USD" ? "USD" : "NGN");
  const setCurrency = useCallback((next) => {
    setChoice(next);
    document.cookie = `${CURRENCY_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }, []);
  const value = useMemo(() => ({
    currency,
    rate: usable ? rate : 0,
    asOf,
    setCurrency,
    money: (naira) => formatMoney(naira, currency, rate),
    relabel: (text) => relabel(text, currency, rate)
  }), [asOf, currency, rate, setCurrency, usable]);
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  return useContext(CurrencyContext);
}

// A naira amount, for pages drawn on the server.
export function Money({ value }) {
  return useCurrency().money(value);
}

// Text with naira figures in it, for pages drawn on the server.
export function Relabel({ children }) {
  return useCurrency().relabel(children);
}

// A listing's headline price ("₦2.9B", "$1.9M a year").
export function ListingPrice({ listing, empty = "" }) {
  return headlinePrice(listing, useCurrency().money).value || empty;
}

// "₦1,500 to the dollar".
export function rateText(rate) {
  return `₦${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(rate)} to the dollar`;
}

// The switch itself. Not shown when no exchange rate is known.
export function CurrencyToggle({ className = "" }) {
  const { currency, rate, setCurrency } = useCurrency();
  if (!rate) return null;
  return (
    <div className={`cur-toggle ${className}`} role="group" aria-label="Show prices in" title={`Dollar prices use ${rateText(rate)}`}>
      <button type="button" className={currency === "NGN" ? "is-on" : ""} aria-pressed={currency === "NGN"} onClick={() => setCurrency("NGN")}>₦<span> Naira</span></button>
      <button type="button" className={currency === "USD" ? "is-on" : ""} aria-pressed={currency === "USD"} onClick={() => setCurrency("USD")}>$<span> USD</span></button>
    </div>
  );
}
