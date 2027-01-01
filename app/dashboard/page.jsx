import Link from "next/link";
import AppShell from "@/components/AppShell";
import { getAdminSession } from "@/lib/auth";
import { getBriefing } from "@/lib/briefing";
import { getLandListings } from "@/lib/listingStore";
import { photoCredits } from "@/lib/photos";
import { forCard, stockCovers } from "@/app/listings/covers";
import BriefingTemplate from "./BriefingTemplate";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Briefing — Squaremeter by CW",
  description: "What land costs across Lagos today, what your budget buys and what was listed this week."
};

const longDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });
const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Lagos" });
const NEWEST_SHOWN = 8;

// The public Briefing: open to everyone, and different every day the listings
// change. One question per section, so there is never much on screen at once.
export default async function BriefingPage() {
  const [brief, admin, listings] = await Promise.all([getBriefing(), getAdminSession(), getLandListings({ summary: true })]);
  const refreshed = brief.syncedAt ? dayMonth.format(new Date(brief.syncedAt)) : null;
  const stock = stockCovers(listings);
  // The newest plots as the cards Find land uses, so a plot looks the same on both pages.
  const newest = listings
    .filter((listing) => listing.workflowStatus === "Published")
    .slice(0, NEWEST_SHOWN)
    .map((listing) => forCard(listing, stock));

  return (
    <AppShell active="dashboard" bleed>
      <div className="bt">
        {brief.total ? (
          <BriefingTemplate brief={brief} newest={newest} date={longDate.format(new Date())} />
        ) : (
          <header className="bt-head">
            <p>{longDate.format(new Date())}</p>
            <h1>No plots are listed yet.</h1>
            <p className="bt-lead">This page fills in as soon as the first plots are listed.</p>
          </header>
        )}

        <footer className="bt-foot">
          <p>
            These are asking prices from the plots CW has listed, not prices that plots sold for.
            {refreshed ? ` The listings were last refreshed on ${refreshed}, and this page changes whenever they do.` : " This page changes whenever the listings do."}
          </p>
          {brief.areas.some((area) => area.photo?.standIn)
            ? <p>Some area views are from Wikimedia Commons, Unsplash and Pexels, not the listed plots. {photoCredits}</p>
            : null}
          {admin ? <p><Link href="/data/briefing">Open the staff briefing</Link></p> : null}
        </footer>
      </div>
    </AppShell>
  );
}
