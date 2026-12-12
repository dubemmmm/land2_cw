import Link from "next/link";
import { ArrowRight } from "lucide-react";
import AppShell from "@/components/AppShell";
import { getAdminSession } from "@/lib/auth";
import { getBriefing } from "@/lib/briefing";
import { photoCredits } from "@/lib/photos";
import BriefingClient from "./BriefingClient";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Briefing — Squaremeter by CW",
  description: "What land costs across Lagos today, what your budget buys and what was listed this week."
};

const longDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });
const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Lagos" });

// The public Briefing: open to everyone, and different every day the listings
// change. One question per section, so there is never much on screen at once.
export default async function BriefingPage() {
  const [brief, admin] = await Promise.all([getBriefing(), getAdminSession()]);
  const refreshed = brief.syncedAt ? dayMonth.format(new Date(brief.syncedAt)) : null;

  return (
    <AppShell active="dashboard">
      <div className="bf">
        {brief.total ? (
          <BriefingClient brief={brief} date={longDate.format(new Date())} />
        ) : (
          <header className="bf-head">
            <p className="bf-date">{longDate.format(new Date())}</p>
            <h1 className="cw-pagehead-title">Briefing</h1>
            <p className="bf-lead">No plots are listed yet. Check back soon.</p>
          </header>
        )}

        <footer className="bf-foot">
          <p>
            These are asking prices from the plots CW has listed, not prices that plots sold for.
            {refreshed ? ` The listings were last refreshed on ${refreshed}, and this page changes whenever they do.` : " This page changes whenever the listings do."}
          </p>
          <p className="bf-credit">Area views are stand-in photos from Wikimedia Commons, not the listed plots. {photoCredits}</p>
          {admin ? <p><Link className="cw-link" href="/data/briefing">Staff briefing <ArrowRight size={14} aria-hidden="true" /></Link></p> : null}
        </footer>
      </div>
    </AppShell>
  );
}
