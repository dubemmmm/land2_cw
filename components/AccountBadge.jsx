"use client";

import Link from "next/link";
import { LogOut, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const initials = (name) => String(name || "").trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

// Shows who is signed in. Fetched in the browser so pages can stay cached.
// variant "nav": text link for the public top bar. variant "rail": initials for the portal rail.
export default function AccountBadge({ variant = "nav" }) {
  const [state, setState] = useState(null);

  useEffect(() => {
    let live = true;
    fetch("/api/account/me", { cache: "no-store" })
      .then((res) => res.json())
      .then((body) => { if (live) setState(body); })
      .catch(() => { if (live) setState({ user: null, admin: false }); });
    return () => { live = false; };
  }, []);

  if (variant === "rail") {
    if (!state?.user && !state?.admin) return null;
    return <AccountMenu user={state.user} admin={state.admin} />;
  }

  if (!state) return <span className="sq-nav-account" aria-hidden="true" />;
  if (state.user) return <Link className="sq-nav-account" href="/account">{state.user.name.split(/\s+/)[0]}</Link>;
  return <Link className="sq-nav-account" href="/login">Sign in</Link>;
}

// The round icon in the portal's top bar. Tapping it opens a small menu with
// who is signed in and a way to sign out.
function AccountMenu({ user, admin }) {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const ref = useRef(null);
  const name = user ? user.name : "CW admin";

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (event.type === "keydown" ? event.key === "Escape" : !ref.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  // Ends every session this browser holds (a buyer's, the admin's, or both),
  // then loads the public site afresh so no signed-in page stays on screen.
  async function signOut() {
    setLeaving(true);
    const post = (url) => fetch(url, { method: "POST" }).catch(() => null);
    await Promise.all([user ? post("/api/account/logout") : null, admin ? post("/api/auth/logout") : null]);
    window.location.assign("/");
  }

  return (
    <div className="avatar-menu" ref={ref}>
      <button type="button" className="avatar" aria-haspopup="menu" aria-expanded={open} aria-label={`Account menu for ${name}`} onClick={() => setOpen((value) => !value)}>
        {user ? initials(user.name) : "CW"}
      </button>
      {open ? (
        <div className="avatar-pop" role="menu">
          <p>Signed in as<b>{name}</b>{user && admin ? <small>and as CW admin</small> : null}</p>
          {user ? <Link role="menuitem" href="/account" onClick={() => setOpen(false)}><UserRound size={16} aria-hidden="true" /> Your account</Link> : null}
          <button type="button" role="menuitem" onClick={signOut} disabled={leaving}><LogOut size={16} aria-hidden="true" /> {leaving ? "Signing out…" : "Sign out"}</button>
        </div>
      ) : null}
    </div>
  );
}
