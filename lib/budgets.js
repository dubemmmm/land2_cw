// The budget stops shared by Find land's slider and the Briefing's budget
// buttons. The last stop of each list (0) means no limit. Safe in the browser.

export const BUDGETS = [50, 100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000, 10000, 0].map((millions) => millions * 1_000_000);
// The same stops in dollars, so they are round figures there too.
export const USD_BUDGETS = [25, 50, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 10000, 0].map((thousands) => thousands * 1000);

// The slider stop for an amount carried in a link (?budget=500000000), in
// either currency. Anything else is "no limit".
export function budgetStopFor(value) {
  const amount = Number(value);
  if (!(amount > 0)) return BUDGETS.length - 1;
  const stop = BUDGETS.indexOf(amount) >= 0 ? BUDGETS.indexOf(amount) : USD_BUDGETS.indexOf(amount);
  return stop >= 0 ? stop : BUDGETS.length - 1;
}
