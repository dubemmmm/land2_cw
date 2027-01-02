import { Children, Fragment } from "react";

// A headline whose words rise into place one after another. Put it inside an
// element marked data-mo="words". Still reads as ordinary text.
export function Words({ text }) {
  return String(text).split(" ").map((word, index) => (
    <Fragment key={index}>
      <span className="mo-w"><span style={{ "--i": index }}>{word}</span></span>{" "}
    </Fragment>
  ));
}

// The same, letter by letter, for a single large word.
export function Letters({ text }) {
  return Array.from(String(text)).map((letter, index) => (
    <span className="mo-w" key={index}><span style={{ "--i": index }}>{letter}</span></span>
  ));
}

// A paragraph that inks in word by word as the reader scrolls through it.
// Plain text is split into words; a link or a figure counts as one word.
export function Scrub({ as: Tag = "p", className, children }) {
  let count = 0;
  const out = [];
  Children.toArray(children).forEach((child, key) => {
    if (typeof child === "string" || typeof child === "number") {
      String(child).split(/(\s+)/).forEach((part, index) => {
        if (!part) return;
        if (/^\s+$/.test(part)) out.push(" ");
        else out.push(<span className="mo-sw" key={`${key}-${index}`} style={{ "--i": count++ }}>{part}</span>);
      });
    } else {
      out.push(<span className="mo-sw" key={key} style={{ "--i": count++ }}>{child}</span>);
    }
  });
  return <Tag className={className} data-mo-scrub="" style={{ "--n": count }}>{out}</Tag>;
}
