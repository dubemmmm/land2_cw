"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useCurrency } from "@/components/Currency";
import { PRICE_GRADIENT, priceScale } from "@/lib/priceColour";

/* ---------- The map: one circle per area, sized by how many plots are there
   and coloured by the typical price of a square metre ---------- */
export default function AreaMap({ areas, selected, onChoose }) {
  const nodeRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const leafletRef = useRef(null);
  const framedRef = useRef(false);
  const chooseRef = useRef(onChoose);
  chooseRef.current = onChoose;
  const [ready, setReady] = useState(false);
  const most = Math.max(1, ...areas.map((item) => item.count));
  const scale = useMemo(() => priceScale(areas.map((item) => item.median)), [areas]);
  const { money } = useCurrency();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !nodeRef.current || mapRef.current) return;
      leafletRef.current = L;
      const map = L.map(nodeRef.current, { zoomControl: false, scrollWheelZoom: false });
      L.control.zoom({ position: "topright" }).addTo(map);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }).addTo(map);
      mapRef.current = map;
      setReady(true);
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      framedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = areas.map((item) => {
      const size = Math.round(34 + 40 * Math.sqrt(item.count / most));
      const on = selected === item.id;
      const marker = L.marker(item.center, {
        title: `${item.name}: ${item.count} plots${item.median ? `, about ${money(item.median)} per m²` : ""}`,
        zIndexOffset: on ? 1000 : 0,
        icon: L.divIcon({
          className: "",
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
          html: `<div class="ls-pin ${on ? "is-on" : ""}" style="width:${size}px;height:${size}px;background:${scale.colour(item.median)};color:${scale.ink(item.median)}">${item.count}<span>${item.name}</span></div>`
        })
      }).addTo(map);
      marker.on("click", () => chooseRef.current(item.id));
      return marker;
    });
  }, [areas, money, most, ready, scale, selected]);

  // Frame the chosen area, or all of them. The first framing has nothing to
  // glide from, so it is set outright.
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map || !areas.length) return;
    const chosen = areas.find((item) => item.id === selected);
    if (chosen && !framedRef.current) map.setView(chosen.center, 13);
    else if (chosen) map.flyTo(chosen.center, 13, { duration: 0.6 });
    else map.fitBounds(L.latLngBounds(areas.map((item) => item.center)), { padding: [50, 50], maxZoom: 13 });
    framedRef.current = true;
  }, [areas, ready, selected]);

  return (
    <>
      <div className="ls-map-canvas" ref={nodeRef} />
      {scale.max ? (
        <div className="ls-map-key">
          <p>Typical price of a square metre</p>
          <i style={{ background: PRICE_GRADIENT }} aria-hidden="true" />
          <span>{money(scale.min)}</span>
          <span>{money(scale.max)}</span>
        </div>
      ) : null}
    </>
  );
}
