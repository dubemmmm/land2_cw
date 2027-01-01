import { randomUUID } from "node:crypto";
import { getDb, nowIso } from "./database.js";

// Enquiries sent from the form on a plot's page, newest first for the desk.
export async function addEnquiry({ listingId = "", listingTitle = "", firstName, lastName, email, phone, message = "" }) {
  const id = randomUUID();
  await (await getDb()).run(
    `INSERT INTO enquiries (id, listing_id, listing_title, first_name, last_name, email, phone, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, listingId, listingTitle, firstName, lastName, email, phone, message, nowIso()
  );
  return id;
}

export async function getEnquiries(limit = 200) {
  return (await getDb()).all(
    `SELECT id, listing_id AS listingId, listing_title AS listingTitle, first_name AS firstName, last_name AS lastName,
            email, phone, message, created_at AS createdAt
     FROM enquiries ORDER BY created_at DESC LIMIT ?`,
    limit
  );
}
