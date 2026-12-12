"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { useState } from "react";

const number = (value) => new Intl.NumberFormat("en-US").format(Number(value) || 0);

function when(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function SyncClient({ initial, airtableReady, photosReady }) {
  const [status, setStatus] = useState(initial);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  // One request does one run. While photos are still waiting, run again; stop
  // if a run copies none, so a photo that cannot be copied does not loop forever.
  async function syncNow() {
    setRunning(true);
    setError("");
    setProgress("Reading Airtable…");
    try {
      for (let round = 0; round < 60; round += 1) {
        const response = await fetch("/api/sync/airtable", { method: "POST" });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "The sync did not finish. Try again in a minute.");
        if (body.busy) {
          setProgress("Another sync is running. Waiting for it…");
          await new Promise((resolve) => setTimeout(resolve, 8000));
          continue;
        }
        setStatus(body);
        const photos = body.photos || {};
        const areaPhotos = body.places?.photos || {};
        const moving = (photos.pending && photos.copied) || (areaPhotos.pending && areaPhotos.copied);
        if (!moving) break;
        setProgress(`Copying photos: ${number((photos.stored || 0) + (areaPhotos.stored || 0))} of ${number((photos.total || 0) + (areaPhotos.total || 0))} done…`);
      }
    } catch (fault) {
      setError(fault.message);
    } finally {
      setRunning(false);
      setProgress("");
    }
  }

  const photos = status?.photos || null;
  const skipped = status?.skipped || [];
  const attention = status?.attention || [];

  return (
    <div className="sync-page">
      <header className="sync-head">
        <div>
          <h1>Listings sync</h1>
          <p>
            Plots are kept in the CW Airtable, in the Land view. The site copies them once a day and whenever you press the button.
            To change a plot, change it in Airtable.
          </p>
        </div>
        <button type="button" className="cw-btn cw-btn-navy" onClick={syncNow} disabled={running || !airtableReady}>
          <RefreshCw size={16} aria-hidden="true" className={running ? "sync-spin" : ""} />
          {running ? "Syncing…" : "Sync now"}
        </button>
      </header>

      {!airtableReady ? <p className="sync-alert" role="alert">Airtable is not connected on this site. The AIRTABLE settings are missing, so plots cannot be copied.</p> : null}
      {airtableReady && !photosReady ? <p className="sync-alert" role="alert">Photo storage is not set up on this site (the S3 settings are missing). Plots will sync, but without photos.</p> : null}
      {error ? <p className="sync-alert" role="alert">{error}</p> : null}
      {status?.error && !error ? <p className="sync-alert" role="alert">The last try, on {when(status.failedAt)}, did not finish: {status.error}</p> : null}
      <p className="sync-progress" role="status">{progress}</p>

      {status?.at ? (
        <>
          <dl className="sync-figures">
            <div><dt>Last synced</dt><dd>{when(status.at)}</dd></div>
            <div><dt>Plots on the site</dt><dd>{number(status.shown)}</dd><small>of {number(status.rows)} rows in the Land view{status.notLive ? `; ${number(status.notLive)} are not marked Live in Airtable` : ""}</small></div>
            <div><dt>In the last run</dt><dd>{number(status.added)} new</dd><small>{number(status.changed)} changed · {number(status.removed)} removed</small></div>
            <div>
              <dt>Photos</dt>
              <dd>{number(photos?.stored)} of {number(photos?.total)}</dd>
              <small>{photos?.pending ? `${number(photos.pending)} still to copy. Press Sync now.` : `on ${number(status.withPhotos)} plots`}</small>
            </div>
            {status.places ? (
              <div>
                <dt>Areas and agents</dt>
                <dd>{status.places.error ? "Not read" : `${number(status.places.places)} places, ${number(status.places.agents)} agents`}</dd>
                <small>{status.places.error || (status.places.photos?.pending ? `${number(status.places.photos.pending)} pictures still to copy. Press Sync now.` : `${number(status.places.photos?.stored)} pictures`)}</small>
              </div>
            ) : null}
          </dl>
          {photos?.note && photosReady ? <p className="sync-alert">{photos.note}</p> : null}

          <section className="sync-section">
            <h2>Rows left off the site <span>{skipped.length}</span></h2>
            {skipped.length ? (
              <>
                <p>These rows are in the Land view but could not be shown. Fix them in Airtable and they appear at the next sync.</p>
                <div className="sync-table-wrap">
                  <table className="sync-table">
                    <thead><tr><th scope="col">Property ID</th><th scope="col">Title</th><th scope="col">Why</th></tr></thead>
                    <tbody>
                      {skipped.map((row, index) => (
                        <tr key={`${row.ref}-${index}`}><td>{row.ref || "—"}</td><td>{row.title || "—"}</td><td>{row.reason}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : <p>Every row in the Land view is on the site.</p>}
          </section>

          <section className="sync-section">
            <h2>On the site, but worth a look <span>{attention.length}</span></h2>
            {attention.length ? (
              <>
                <p>Buyers can see these plots, with a gap. A plot with no price shows "Price on request"; one with no photo and no thumbnail image shows its drawing.</p>
                <div className="sync-table-wrap">
                  <table className="sync-table">
                    <thead><tr><th scope="col">Property ID</th><th scope="col">Title</th><th scope="col">What is missing</th></tr></thead>
                    <tbody>
                      {attention.map((row, index) => (
                        <tr key={`${row.ref}-${index}`}><td>{row.ref || "—"}</td><td>{row.title}</td><td>{row.reasons.join(". ")}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : <p>Nothing is missing.</p>}
          </section>
        </>
      ) : (
        <p className="sync-empty">The site has not been synced with Airtable yet. Press <b>Sync now</b> to copy the plots across. The first run also copies every photo, which takes a few minutes; keep this page open until it finishes.</p>
      )}

      <p className="sync-foot">
        Buyers are shown the title, area, price, size, overview, the photos in Image 1 to 7 (or the thumbnail image when a row has none), and the agent&rsquo;s name and phone number.
        The address, map pin, contact number and other internal columns are never copied to the site. <Link href="/listings">See the plots as buyers do</Link>.
      </p>
    </div>
  );
}
