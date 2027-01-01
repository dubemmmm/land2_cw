import { INSET, aerialScene } from "@/lib/aerial";
import { formatSqm } from "@/lib/plot";

// Drawing sizes. The picture scales to whatever frame it is put in.
const SIZES = { card: [400, 300], page: [720, 480], thumb: [200, 150] };

// A plot with no photo of its own, shown as its area from above: the boundary
// marked, everything outside it dimmed, the plot's size lettered on it and a
// small street-level picture with that size drawn to scale.
//
// It fills its parent, which must be positioned and have a size of its own.
//   variant "card"  the whole picture, for a card
//           "page"  the same, drawn finer for the plot's own page
//           "thumb" the area and its boundary only
// `bare` leaves off the words, for a frame that letters its own.
// Renders nothing for an area with no boundary on file (see hasAerial).
export default function AerialView({ areaId, areaName = "", estate = "", sizeSqm = 0, variant = "card", bare = false }) {
  const [width, height] = SIZES[variant] || SIZES.card;
  const scene = aerialScene({ areaId, estate, sizeSqm, width, height, inset: variant !== "thumb" });
  if (!scene) return null;
  const words = variant !== "thumb" && !bare;
  const place = scene.part && estate ? `${estate}, ${areaName}` : areaName;
  const size = sizeSqm > 0 ? formatSqm(sizeSqm) : "";
  const label = `${place || "The area"} seen from above with its boundary marked. Not a photo of the plot.${size ? ` The plot is ${size} square metres.` : ""}`;
  const { inset } = scene;

  return (
    <span className={`av av-${variant} ${words && size ? "is-lettered" : ""}`} role="img" aria-label={label} style={{ "--av-ratio": `${width} / ${height}`, "--av-wide": width / height }}>
      <span className="av-stage">
        <Tiles tiles={scene.tiles} />
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
          <path className="av-veil" d={scene.veil} fillRule="evenodd" />
          {scene.part ? <path className="av-part" d={scene.part} /> : null}
          <path className={`av-line ${scene.part ? "is-wider" : ""}`} d={scene.outline} />
        </svg>
      </span>

      {words ? (
        <span className="av-tag">
          <b>{place} from above</b>
          <span>Not a photo of the plot</span>
        </span>
      ) : null}
      {words && size ? <span className="av-size"><b>{size}<i>m²</i></b></span> : null}

      {inset ? (
        <span className="av-inset">
          <Tiles tiles={inset.tiles} />
          <svg viewBox={`0 0 ${INSET} ${INSET}`} aria-hidden="true">
            <rect className="av-plot-shade" x={inset.plot.x} y={inset.plot.y} width={inset.plot.width} height={inset.plot.height} />
            <rect className="av-plot" x={inset.plot.x} y={inset.plot.y} width={inset.plot.width} height={inset.plot.height} />
            {/* Corner beacons, as on a survey plan. */}
            {[[0, 0], [1, 0], [0, 1], [1, 1]].map(([right, down]) => (
              <rect className="av-beacon" key={`${right}${down}`} x={inset.plot.x + right * inset.plot.width - 2} y={inset.plot.y + down * inset.plot.height - 2} width="4" height="4" />
            ))}
            <path className="av-bar" d={`M8 ${INSET - 13}v5h${inset.bar.length}v-5`} />
          </svg>
          <span className="av-inset-top">Size to scale</span>
          <span className="av-inset-bar" style={{ left: `${((8 + inset.bar.length) / INSET) * 100}%` }}>{formatSqm(inset.bar.metres)} m</span>
        </span>
      ) : null}
    </span>
  );
}

function Tiles({ tiles }) {
  return tiles.map((tile) => (
    <img
      key={tile.src}
      src={tile.src}
      alt=""
      loading="lazy"
      decoding="async"
      draggable="false"
      style={{ left: `${tile.left}%`, top: `${tile.top}%`, "--w": `${tile.width}%`, "--h": `${tile.height}%` }}
    />
  ));
}
