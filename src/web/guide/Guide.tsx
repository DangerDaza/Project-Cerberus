// The guide, as a page: its list of chapters, or one chapter.

import { Fragment, useEffect, type ReactNode } from "react";
import { Frame, href, rootWords, useApp, type IndexWord } from "../App.tsx";
import { chaptersFor, type GuideBlock } from "./chapters.ts";
import { placeBefore } from "./from.ts";
import { partsHere } from "./has.ts";

/**
 * A line of the guide, with its marks turned into what they mean: *stars* are
 * the words a screen shows, and [[id|words]] leads to another chapter. A way
 * to a chapter this copy does not have is left as plain words.
 */
function Line({ text, known }: { text: string; known: ReadonlySet<string> }): ReactNode {
  const parts = text.split(/(\*[^*]+\*|\[\[[^\]|]+\|[^\]]+\]\])/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <b key={i}>{part.slice(1, -1)}</b>;
        const link = /^\[\[([^\]|]+)\|([^\]]+)\]\]$/.exec(part);
        if (link) return known.has(link[1]!) ? <a key={i} href={href.guide(link[1])}>{link[2]}</a> : <Fragment key={i}>{link[2]}</Fragment>;
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </>
  );
}

function Block({ block, known }: { block: GuideBlock; known: ReadonlySet<string> }) {
  if ("p" in block) return <p><Line text={block.p} known={known} /></p>;
  if ("h" in block) return <h3>{block.h}</h3>;
  if ("list" in block)
    return (
      <ul className="guide-list">
        {block.list.map((item, i) => (
          <li key={i}><Line text={item} known={known} /></li>
        ))}
      </ul>
    );
  if ("steps" in block)
    return (
      <ol className="guide-steps">
        {block.steps.map((item, i) => (
          <li key={i}><Line text={item} known={known} /></li>
        ))}
      </ol>
    );
  if ("where" in block)
    return (
      <p className="guide-where">
        <span className="guide-label">Where it is</span>
        <span><Line text={block.where} known={known} /></span>
      </p>
    );
  return (
    <p className="guide-young">
      <span className="guide-label">Good to know</span>
      <span><Line text={block.young} known={known} /></span>
    </p>
  );
}

/** Where "back" leads from the guide: the story it was opened from, if it was opened from one. */
function wayBack(): { story?: string; words: IndexWord[] } {
  const from = placeBefore();
  const story = /^#\/world\/[^/]+\/story\/\d+/.exec(from)?.[0];
  if (story) return { story, words: [{ to: story, word: "Back to the story" }] };
  if (/^#\/world\/[^/]+/.test(from)) return { words: [{ to: from, word: "Back to the world" }] };
  return { words: [] };
}

export function Guide({ chapter }: { chapter: string }) {
  const { app } = useApp();
  const groups = chaptersFor(partsHere());
  const all = groups.flatMap((g) => g.chapters);
  const known = new Set(all.map((c) => c.id));
  const at = all.findIndex((c) => c.id === chapter);
  const shown = at >= 0 ? all[at] : undefined;
  const back = wayBack();

  useEffect(() => {
    document.title = shown ? `${shown.title}, the guide, Cerberus` : "The guide, Cerberus";
    return () => {
      document.title = "Cerberus";
    };
  }, [shown]);

  // A new chapter starts at its top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [chapter]);

  const root = rootWords("guide", app.phoneLink);
  const words = back.words.length > 0 ? [...root, back.words] : root;

  return (
    <Frame name="Cerberus" words={words} back={back.story}>
      {shown ? (
        <main className="page guide" aria-labelledby="guide-title">
          <div className="page-head">
            <p className="guide-crumb">
              <a href={href.guide()}>The guide</a>
            </p>
            <h1 id="guide-title">{shown.title}</h1>
            <p>{shown.line}</p>
          </div>
          <div className="guide-body">
            {shown.body.map((block, i) => (
              <Block key={i} block={block} known={known} />
            ))}
          </div>
          <nav className="guide-turn" aria-label="Other chapters">
            {all[at + 1] && (
              <a href={href.guide(all[at + 1]!.id)} rel="next">
                <small>Next</small>
                {all[at + 1]!.title}
              </a>
            )}
            {all[at - 1] && (
              <a href={href.guide(all[at - 1]!.id)} rel="prev">
                <small>Before</small>
                {all[at - 1]!.title}
              </a>
            )}
            <a href={href.guide()}>
              <small>All of it</small>
              The guide
            </a>
          </nav>
        </main>
      ) : (
        <main className="page guide" aria-labelledby="guide-title">
          <div className="page-head">
            <h1 id="guide-title">The guide</h1>
            <p>
              What Cerberus does, in plain words, a short chapter to a part. {chapter && "There is no chapter of that name. "}Begin with the first, or go to whatever you are
              looking at.
            </p>
          </div>
          {groups.map((g) => (
            <section key={g.title} className="section" aria-label={g.title}>
              <div className="section-head">
                <h3>{g.title}</h3>
              </div>
              <div className="card-list">
                {g.chapters.map((c) => (
                  <a key={c.id} className="list-row" href={href.guide(c.id)}>
                    <div className="list-row-main">
                      <div className="list-row-title">{c.title}</div>
                      <div className="list-row-sub">{c.line}</div>
                    </div>
                  </a>
                ))}
              </div>
            </section>
          ))}
        </main>
      )}
    </Frame>
  );
}
