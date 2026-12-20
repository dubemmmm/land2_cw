// One colour ramp for price per m², shared by both maps: pale yellow for the
// cheapest area through orange and red to deep plum for the dearest. Warm, so
// it stands apart from the blue water and green land of the map underneath.
// No database access, so it is safe in client components.

const STOPS = ["#fbe3a1", "#f7b24a", "#ec7434", "#c93a4e", "#7a1f6b"];
export const NO_PRICE_COLOUR = "#9aa0ae";
export const PRICE_GRADIENT = `linear-gradient(to right, ${STOPS.join(", ")})`;

// values: the prices on the map. Returns { min, max, colour(price), ink(price) }.
// Prices in Lagos run from tens of thousands to millions a square metre, so the
// ramp is spread by ratio (a log scale); otherwise every cheap area looks alike.
export function priceScale(values) {
  const prices = values.map(Number).filter((value) => value > 0);
  const min = prices.length ? Math.min(...prices) : 0;
  const max = prices.length ? Math.max(...prices) : 0;
  const place = (price) => (max > min ? Math.max(0, Math.min(1, Math.log(price / min) / Math.log(max / min))) : 1);
  return {
    min,
    max,
    colour: (price) => (Number(price) > 0 && max ? mix(place(Number(price))) : NO_PRICE_COLOUR),
    // Lettering that can be read on that colour.
    ink: (price) => (Number(price) > 0 && max && place(Number(price)) < 0.4 ? "#111d42" : "#ffffff")
  };
}

function mix(at) {
  const span = at * (STOPS.length - 1);
  const index = Math.min(STOPS.length - 2, Math.floor(span));
  const from = rgb(STOPS[index]);
  const to = rgb(STOPS[index + 1]);
  const part = span - index;
  return `#${from.map((channel, i) => Math.round(channel + (to[i] - channel) * part).toString(16).padStart(2, "0")).join("")}`;
}

function rgb(hex) {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
}
