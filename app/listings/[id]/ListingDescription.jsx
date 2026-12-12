import { readDescription } from "@/lib/description";

// The seller's description, set out as it was meant to read: opening
// paragraphs, then each headed part with its facts or list.
export default function ListingDescription({ text }) {
  const blocks = readDescription(text);
  const intro = [];
  const parts = [];
  const notes = [];
  for (const block of blocks) {
    if (block.type === "note") notes.push(block);
    else if (block.type === "h") parts.push({ title: block.text, blocks: [] });
    else if (parts.length) parts.at(-1).blocks.push(block);
    else intro.push(block);
  }

  return (
    <div className="ld">
      {intro.length ? <div className="ld-intro">{intro.map((block, index) => <Block block={block} key={index} />)}</div> : null}
      {parts.length ? (
        <div className={`ld-parts ${parts.length > 1 ? "is-split" : ""}`}>
          {parts.map((part, index) => (
            <section className="ld-part" key={index}>
              <h3>{part.title}</h3>
              {part.blocks.map((block, at) => <Block block={block} key={at} />)}
            </section>
          ))}
        </div>
      ) : null}
      {notes.map((note, index) => <p className="ld-note" key={index}><b>Note</b> {note.text}</p>)}
    </div>
  );
}

function Block({ block }) {
  if (block.type === "facts") {
    return (
      <dl className="ld-facts">
        {block.rows.map(([label, value], index) => (
          <div key={index}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
    );
  }
  if (block.type === "ul") return <ul className="ld-list">{block.items.map((item, index) => <li key={index}>{item}</li>)}</ul>;
  if (block.type === "ol") return <ol className="ld-list ld-steps">{block.items.map((item, index) => <li key={index}>{item}</li>)}</ol>;
  return <p>{block.text}</p>;
}
