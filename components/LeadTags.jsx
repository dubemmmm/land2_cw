"use client";

import { useEffect } from "react";

// Keeps the campaign tags (utm_source and the rest) a visitor arrived with for
// the rest of their session, so a form sent three pages later still carries them.
export default function LeadTags() {
  useEffect(() => {
    try {
      const tags = {};
      for (const [key, value] of new URLSearchParams(window.location.search)) {
        if (/^utm_[a-z]{2,12}$/.test(key) && value) tags[key] = value.slice(0, 120);
      }
      if (Object.keys(tags).length) window.sessionStorage.setItem("sq_utm", JSON.stringify(tags));
    } catch {
      // Storage is off: forms are sent without tags.
    }
  }, []);
  return null;
}
