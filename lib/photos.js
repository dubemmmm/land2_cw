// Area photography, hot-linked from Wikimedia Commons (CC BY-SA), Unsplash and
// Pexels (their own free licences). These are area views, not photos of any
// listed plot. Each was checked against its caption before being filed under a
// neighbourhood: only add one here if its source names the place. The credit
// line must stay while the Wikimedia photos are used.
const commons = (path, width) => {
  const file = path.split("/").pop();
  // Commons only serves a fixed set of thumbnail widths (500, 960, 1920 among them).
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${path}/${width}px-${file}`;
};
const unsplash = (id, width) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${width}&q=75`;
// `crop` keeps the subject in frame when a tall photo is cut to a wide tile.
const pexels = (path, width, crop = "") => `https://images.pexels.com/photos/${path}?auto=compress&cs=tinysrgb&w=${width}${crop ? `&h=${Math.round(width / 1.5)}&fit=crop&${crop}` : ""}`;

const sources = {
  ikoyi: { path: "d/d0/Ikoyi%2C_Lagos%2C_Nigeria.jpg", place: "Ikoyi", credit: "Reginald Bassey", license: "CC BY-SA 4.0" },
  bananaIsland: { pexels: "41353364/pexels-photo-41353364/free-photo-of-aerial-view-of-banana-island-lagos-nigeria.jpeg", place: "Banana Island", credit: "Taiwo Samson", license: "Pexels" },
  falomo: { unsplash: "1765475467677-579353b25ce0", place: "Victoria Island from Falomo Bridge", credit: "Malik Buraimoh", license: "Unsplash" },
  victoriaIsland: { path: "7/72/Aerial_view_of_victoria_island_in_Lagos%2C_Nigeria_with_habours_for_yatches.jpg", place: "Victoria Island waterfront", credit: "Ayorinde Ogundele", license: "CC BY-SA 4.0" },
  ekoAtlantic: { pexels: "38257640/pexels-photo-38257640/free-photo-of-eko-atlantic-city-waterfront-skyline-lagos.jpeg", crop: "crop=focalpoint&fp-y=0.36", place: "Eko Atlantic", credit: "FERA", license: "Pexels" },
  linkBridge: { unsplash: "1744907895363-d351aa6019ef", place: "Lekki, at the Lekki–Ikoyi Link Bridge", credit: "Tunde Buremo", license: "Unsplash" },
  lekki: { path: "a/a7/Areal_view_of_Lekki_phase_1%2C_Lagos%2C_Nigeria.jpg", place: "Lekki Phase 1", credit: "Madewun", license: "CC BY-SA 4.0" },
  skyline: { path: "1/12/Lagos_skyline.jpg", place: "Lagos skyline", credit: "Clara Sanchiz", license: "CC BY-SA 2.0" },
  bridgeNight: { path: "c/c7/Night-view-of-lekki-link-bridge.jpg", place: "Lekki–Ikoyi Link Bridge at night", credit: "S.aderogba", license: "CC BY-SA 4.0" },
  ibejuCoast: { path: "b/b5/Palm_trees_beside_Dangote_Refinery_at_leki_village_Lagos_Nigeria.jpg", place: "Ibeju Lekki coast, at Lekki village", credit: "GodwinPaya", license: "CC BY-SA 4.0" },
  farmland: { path: "a/a7/Aerial_view_of_a_framland_in_the_outskirt_of_Lagos%2C_Nigeria.jpg", place: "Outskirts of Lagos", credit: "Ayorinde Ogundele", license: "CC BY-SA 4.0" }
};

export function photo(key, width = 960) {
  const source = sources[key];
  if (!source) return null;
  const src = source.unsplash ? unsplash(source.unsplash, width) : source.pexels ? pexels(source.pexels, width, source.crop) : commons(source.path, width);
  return { ...source, src };
}

// Which area view stands in for each neighbourhood.
const byNeighborhood = {
  ikoyi: "ikoyi",
  "banana-island": "bananaIsland",
  "victoria-island": "falomo",
  oniru: "victoriaIsland",
  "eko-atlantic": "ekoAtlantic",
  "lekki-phase-1": "lekki",
  lekki: "linkBridge",
  ajah: "farmland",
  "ibeju-lekki": "ibejuCoast"
};

export function areaPhoto(neighborhoodId, width = 960) {
  return photo(byNeighborhood[neighborhoodId], width);
}

export const photoCredits = Object.values(sources)
  .map((source) => `${source.place}: ${source.credit}, ${source.license}`)
  .join(" · ");
