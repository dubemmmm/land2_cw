import AppShell from "@/components/AppShell";
import { requireAdminPage } from "@/lib/auth";
import { airtableConfig, getSyncStatus } from "@/lib/airtableSync";
import { s3Config } from "@/lib/s3";
import SyncClient from "./SyncClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Listings sync — Squaremeter by CW" };

// Plots are edited in Airtable. This page shows when they were last copied to
// the site, lets staff copy them now, and lists the rows that need fixing there.
export default async function ListingsSyncPage() {
  await requireAdminPage("/data/listings");
  return (
    <AppShell active="desk">
      <SyncClient initial={await getSyncStatus()} airtableReady={Boolean(airtableConfig())} photosReady={Boolean(s3Config())} />
    </AppShell>
  );
}
