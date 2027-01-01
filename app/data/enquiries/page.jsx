import AppShell from "@/components/AppShell";
import { requireAdminPage } from "@/lib/auth";
import { getEnquiries } from "@/lib/enquiryStore";
import { formatDate } from "@/lib/metrics";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plot enquiries — Squaremeter by CW" };

// What visitors sent from the form on a plot's page, newest first.
export default async function EnquiriesPage() {
  await requireAdminPage("/data/enquiries");
  const enquiries = await getEnquiries();
  return (
    <AppShell active="desk">
      <div className="enq-desk">
        <h1>Plot enquiries</h1>
        <p>{enquiries.length ? `${enquiries.length} received, newest first.` : "No enquiries have been sent yet."}</p>
        {enquiries.length ? (
          <div className="focus-table-wrap">
            <table className="focus-table focus-table-wide">
              <thead>
                <tr><th scope="col">Received</th><th scope="col">Name</th><th scope="col">Contact</th><th scope="col">Plot</th><th scope="col">Message</th></tr>
              </thead>
              <tbody>
                {enquiries.map((item) => (
                  <tr key={item.id}>
                    <td>{formatDate(item.createdAt)}</td>
                    <th scope="row">{item.firstName} {item.lastName}</th>
                    <td><a href={`mailto:${item.email}`}>{item.email}</a><br />{item.phone}</td>
                    <td>{item.listingId ? <a href={`/listings/${item.listingId}`}>{item.listingTitle || "Open the plot"}</a> : "General"}</td>
                    <td>{item.message || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
