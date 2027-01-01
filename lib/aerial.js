// The view from above that stands in for a plot with no photo of its own: its
// area seen from a satellite with the boundary marked, and a small street-level
// picture with the plot's size drawn to scale. Pure geometry, no network and no
// database, so it is safe on the server and in the browser.
//
// The site does not know where a plot is, only which area it is in. Nothing
// here places a plot: the small picture is an ordinary street in the area.

import { AREA_SHAPES, PART_SHAPES } from "./areaShapes.js";
import { plotOutline } from "./plot.js";

// Shown wherever the imagery is.
export const AERIAL_CREDIT = "Satellite imagery: Esri, Maxar, Earthstar Geographics";

const TILE = 256;
const MAX_ZOOM = 19;
const EQUATOR_M = 40_075_016.686;
// The small picture is square, this many units a side in its own drawing.
export const INSET = 120;
// How much of the small picture the plot's long side takes up.
const PLOT_SHARE = 0.5;
const BAR_STEPS = [5, 10, 20, 50, 100, 200, 500, 1000, 2000];

const tileUrl = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
const slug = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const round = (value) => Math.round(value * 100) / 100;

export function hasAerial(areaId) {
  return Boolean(AREA_SHAPES[areaId]);
}

// Whether a listing's part of its area (Osborne Foreshore) is picked out in the picture.
export function hasAerialPart(areaId, estate) {
  return Boolean(partOf(areaId, estate));
}

// The part of an area a listing names, when that part has a boundary of its own.
function partOf(areaId, estate) {
  const part = PART_SHAPES[slug(estate)];
  return part?.area === areaId ? part : null;
}

// Latitude and longitude to the web map's square, each axis running 0 to 1.
function project([lat, lng]) {
  const sin = Math.sin((lat * Math.PI) / 180);
  return [(lng + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
}

// A picture `width` by `height` with `centre` (projected) sitting at `anchor`
// (fractions of the picture) and `scale` drawing units to one unit of the map.
// Returns the map tiles that cover it, placed in percent so the picture can be
// any size on screen, and `at`, which puts a projected point in drawing units.
function frame(centre, scale, width, height, anchor = [0.5, 0.5]) {
  const zoom = Math.max(1, Math.min(MAX_ZOOM, Math.ceil(Math.log2(scale / TILE) - 0.25)));
  const world = TILE * 2 ** zoom;
  const shrink = scale / world;
  const left = centre[0] * world - (anchor[0] * width) / shrink;
  const top = centre[1] * world - (anchor[1] * height) / shrink;
  const tiles = [];
  for (let y = Math.floor(top / TILE); y * TILE < top + height / shrink; y += 1) {
    for (let x = Math.floor(left / TILE); x * TILE < left + width / shrink; x += 1) {
      tiles.push({
        src: tileUrl(zoom, x, y),
        left: round(((x * TILE - left) * shrink * 100) / width),
        top: round(((y * TILE - top) * shrink * 100) / height),
        width: round((TILE * shrink * 100) / width),
        height: round((TILE * shrink * 100) / height)
      });
    }
  }
  return {
    tiles,
    at: (point) => [round((point[0] - centre[0]) * scale + anchor[0] * width), round((point[1] - centre[1]) * scale + anchor[1] * height)]
  };
}

function pathOf(outline, view) {
  return `${outline.map((point, index) => `${index ? "L" : "M"}${view.at(project(point)).join(" ")}`).join("")}Z`;
}

// Everything the picture draws, or null for an area with no boundary on file.
//   { width, height, tiles, outline, part, veil, inset }
// outline, part and veil are SVG paths in a width-by-height drawing; veil is
// the picture with the area cut out of it, for dimming what lies outside.
// inset is null when the plot's size is not known or `inset` is false.
export function aerialScene({ areaId, estate = "", sizeSqm = 0, width = 400, height = 300, inset = true }) {
  const area = AREA_SHAPES[areaId];
  if (!area) return null;
  const part = partOf(areaId, estate);
  const ring = area.outline.map(project);
  const xs = ring.map((point) => point[0]);
  const ys = ring.map((point) => point[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // The boundary fills most of the picture, a little above the middle so the
  // size lettered along the bottom does not sit on it.
  const scale = Math.min((width * 0.84) / (maxX - minX), (height * 0.7) / (maxY - minY));
  const view = frame([(minX + maxX) / 2, (minY + maxY) / 2], scale, width, height, [0.5, 0.46]);
  const outline = pathOf(area.outline, view);
  return {
    width,
    height,
    tiles: view.tiles,
    outline,
    part: part ? pathOf(part.outline, view) : "",
    veil: `M0 0H${width}V${height}H0Z${outline}`,
    inset: inset && sizeSqm > 0 ? sizeInset((part || area).sample, sizeSqm) : null
  };
}

// A street in the area with a rectangle of the plot's size drawn over it.
//   { tiles, plot: { x, y, width, height }, bar: { length, metres } }
// in a drawing INSET units square. The rectangle is 1:2 because a plot's real
// shape is not recorded; only its area is to scale (lib/plot.js).
function sizeInset(sample, sizeSqm) {
  const plot = plotOutline(sizeSqm);
  const metresAcrossMap = EQUATOR_M * Math.cos((sample[0] * Math.PI) / 180);
  // Metres to one drawing unit. Never finer than the imagery itself.
  const finest = metresAcrossMap / (TILE * 2 ** MAX_ZOOM) / 1.15;
  const metres = Math.max(plot.depth / (INSET * PLOT_SHARE), finest);
  const view = frame(project(sample), metresAcrossMap / metres, INSET, INSET);
  const width = plot.depth / metres;
  const height = plot.frontage / metres;
  const barMetres = [...BAR_STEPS].reverse().find((step) => step / metres <= INSET * 0.36) || BAR_STEPS[0];
  return {
    tiles: view.tiles,
    plot: { x: round((INSET - width) / 2), y: round((INSET - height) / 2), width: round(width), height: round(height) },
    bar: { length: round(barMetres / metres), metres: barMetres }
  };
}
