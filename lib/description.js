// A listing's description arrives from Airtable as plain text that staff lay
// out by hand: a paragraph or two, then headings, "Label: value" lines, dashed
// or numbered lists. This reads that layout back into blocks so the page can
// set it properly. Nothing is reworded; a line that fits no pattern stays a paragraph.
//
// Blocks: { type: "p" | "h" | "note", text } · { type: "facts", rows: [[label, value]] }
//         · { type: "ul" | "ol", items: [text] }

const BULLET = /^(?:[-–•*·▪●]|✅|✔️?|➡️?|🔹)\s*/u;
const NUMBER = /^\d{1,2}[.)]\s+/;
const PICTURE = /^(?:[\p{Extended_Pictographic}️‍]\s*)+/u;
const FACT = /^([A-Za-z][^:]{1,40}):\s+(\S.*)$/;
// Words a heading ends with, or starts with, in these listings.
const HEADING_END = /\b(details|highlights|features|terms|fees?|requirements|options|benefits|amenities|documents|overview|summary|information|advantages|buyers?)$/i;
// Openings that mark a heading only at the start of a group of lines: inside a
// list, "Ideal for luxury homes" is one more item.
const HEADING_START = /^(why|ideal for|suitable for|about|what)\b/i;
// A label on one line with its value on the next ("Land Size" / "1,200 sqm").
const LABEL_ALONE = /^(property type|location|land size|plot size|size|title|title document|price|sale price|asking price|land use|status|zoning|dimensions?)$/i;
const SHORT = 70;

export function readDescription(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n").map(classify);
  const blocks = [];
  const last = () => blocks.at(-1);
  // Adds to the list or fact block being built, or starts one. A blank line does
  // not end it: staff often leave one in the middle of a list.
  const add = (type, key, value) => {
    if (last()?.type === type && !last().closed) last()[key].push(value);
    else blocks.push({ type, [key]: [value] });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const prev = lines[i - 1];
    const next = lines[i + 1];
    // The line after this one, looking past a single blank line.
    const after = next?.kind === "blank" ? i + 2 : i + 1;
    if (line.kind === "blank") continue;
    if (line.kind === "fact") add("facts", "rows", [line.label, line.text]);
    else if (line.kind === "bullet") add("ul", "items", line.text);
    else if (line.kind === "number") add("ol", "items", line.text);
    else if (line.kind === "note") blocks.push({ type: "note", text: line.text });
    else if (line.short && LABEL_ALONE.test(line.text) && lines[after]?.kind === "text" && lines[after].short) {
      add("facts", "rows", [line.text, lines[after].text]);
      i = after;
    } else if (line.kind === "heading" || isHeading(line, prev, next, i)) blocks.push({ type: "h", text: line.text.replace(/:$/, "") });
    else if (line.short && ((prev?.kind === "text" && prev.short) || (next?.kind === "text" && next.short))) {
      // Short lines stacked with no markers are a list written without dashes.
      add("ul", "items", line.text);
    } else {
      blocks.push({ type: "p", text: line.text });
    }
    // A heading or paragraph ends whatever list came before it.
    if (["h", "p", "note"].includes(last().type)) blocks.slice(0, -1).forEach((block) => { block.closed = true; });
  }
  return blocks.map(({ closed, ...block }) => block);
}

function classify(raw) {
  const bulleted = BULLET.test(raw.trim());
  const text = raw.trim().replace(BULLET, "").replace(PICTURE, "").trim();
  if (!text) return { kind: "blank" };
  const short = text.length <= SHORT && !/[.!;,]$/.test(text);
  if (/^note:\s*/i.test(text)) return { kind: "note", text: text.replace(/^note:\s*/i, "") };
  if (NUMBER.test(text)) return { kind: "number", text: text.replace(NUMBER, "") };
  const fact = text.match(FACT);
  if (fact && fact[1].split(/\s+/).length <= 5 && !/https?$/i.test(fact[1])) return { kind: "fact", label: fact[1].trim(), text: fact[2].trim() };
  if (bulleted) return { kind: "bullet", text };
  // "Highlights:" is a heading. A longer line ending in a colon leads into a list.
  if (/:$/.test(text)) return text.length <= 40 ? { kind: "heading", text } : { kind: "text", text, short: false };
  return { kind: "text", text, short };
}

const listed = (line) => ["fact", "bullet", "number"].includes(line?.kind);

function isHeading(line, prev, next, index) {
  if (line.kind !== "text" || !line.short || !next || /^[₦$\d]/.test(line.text)) return false;
  const opens = index === 0 || prev.kind === "blank" || listed(prev);
  if (HEADING_END.test(line.text) || /\?$/.test(line.text)) return true;
  if (!opens) return false;
  if (HEADING_START.test(line.text)) return true;
  // A short line directly above a list.
  if (listed(next)) return true;
  // A titled line directly above a paragraph ("Requirements Before Inspection").
  if (next.kind === "text" && !next.short && line.text.length <= 50 && titled(line.text)) return true;
  // A short line standing alone between blank lines, with more to follow.
  return index > 0 && prev.kind === "blank" && next.kind === "blank" && line.text.length <= 60;
}

// Most words capitalised, as headings are typed.
function titled(text) {
  const words = text.split(/\s+/).filter((word) => /^[A-Za-z]/.test(word));
  return words.length >= 2 && words.filter((word) => /^[A-Z]/.test(word)).length / words.length >= 0.6;
}
