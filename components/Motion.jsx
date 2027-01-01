"use client";

import { useEffect, useRef } from "react";

// The one script behind every animation on the public pages. Markup opts in:
//   data-mo="rise|fade|wipe|words"  plays once when the element scrolls into view
//   data-mo-group                   each child plays on its own, staggered with its neighbours
//   data-mo-scrub                   gets --p (0 to 1 as it is read) and --v (0 to 1 across the viewport)
// The hidden starting states live in motion.css under html.mo-ready, a class the
// inline script in layout.jsx sets only when motion is wanted, so nothing is ever
// hidden for a visitor who asked for reduced motion or whose script did not run.
export default function MotionRoot() {
  const bar = useRef(null);

  useEffect(() => {
    const root = document.documentElement;
    window.__mo = true;
    if (!root.classList.contains("mo-ready")) {
      // No animation wanted: the bar still needs to know the page has moved.
      const mark = () => root.toggleAttribute("data-scrolled", window.scrollY > 8);
      mark();
      window.addEventListener("scroll", mark, { passive: true });
      return () => window.removeEventListener("scroll", mark);
    }

    const seen = new WeakSet();
    const scrubbing = new Set();

    const reveal = new IntersectionObserver((entries) => {
      const perGroup = new Map();
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        reveal.unobserve(el);
        const parent = el.parentElement;
        if (parent && parent.hasAttribute("data-mo-group")) {
          const n = perGroup.get(parent) || 0;
          perGroup.set(parent, n + 1);
          el.style.setProperty("--mo-d", `${Math.min(n, 8) * 80}ms`);
        }
        el.setAttribute("data-in", "");
      }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.01 });

    const near = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) scrubbing.add(entry.target);
        else scrubbing.delete(entry.target);
      }
      schedule();
    }, { rootMargin: "25% 0px" });

    const clamp = (value) => Math.max(0, Math.min(1, value));
    let frame = 0;
    function paint() {
      frame = 0;
      const vh = window.innerHeight;
      const y = window.scrollY;
      root.toggleAttribute("data-scrolled", y > 8);
      const max = root.scrollHeight - vh;
      if (bar.current) bar.current.style.setProperty("--mo-scroll", max > 0 ? clamp(y / max).toFixed(4) : "0");
      scrubbing.forEach((el) => {
        const rect = el.getBoundingClientRect();
        el.style.setProperty("--p", clamp((vh * 0.88 - rect.top) / (rect.height + vh * 0.4)).toFixed(3));
        el.style.setProperty("--v", clamp((vh - rect.top) / (vh + rect.height)).toFixed(3));
      });
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(paint);
    }

    let scanning = 0;
    function scan() {
      scanning = 0;
      document.querySelectorAll("[data-mo]:not([data-in]), [data-mo-group] > :not([data-in])").forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        reveal.observe(el);
      });
      document.querySelectorAll("[data-mo-scrub]").forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        near.observe(el);
      });
    }
    // Pages change and lists re-filter without a reload, so watch for new markup.
    const added = new MutationObserver(() => {
      if (!scanning) scanning = requestAnimationFrame(scan);
    });

    scan();
    paint();
    added.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);

    return () => {
      reveal.disconnect();
      near.disconnect();
      added.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(scanning);
    };
  }, []);

  return <div className="mo-progress" ref={bar} aria-hidden="true" />;
}
