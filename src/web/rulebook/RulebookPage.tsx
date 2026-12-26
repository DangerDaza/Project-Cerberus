// The Rule book page: the whole book, to look something up in or to read from
// a chapter down. It only reads. The credit the book's licence asks for is at
// the foot of every view of it, word for word.

import { Fragment, useEffect, useState, type ReactNode } from "react";
import type { RuleBlock, RuleEntryView, RuleHit, RuleKind, RuleSection, RuleSectionView, RuleStatBlock, RulebookInfo } from "../../shared/rulebook.ts";
import { ABILITIES } from "../../shared/rulebook-play.ts";
import { api, messageOf } from "../api.ts";
import { href } from "../App.tsx";
import { Field, Loading, Notice } from "../ui.tsx";

const KIND_WORD: Record<RuleKind | "section", string> = {
  spell: "Spell",
  creature: "Creature",
  "magic-item": "Magic item",
  feat: "Feat",
  species: "Species",
  background: "Background",
  class: "Class",
  rule: "Rules term",
  weapon: "Weapon",
  armor: "Armor",
  section: "Section",
};

/** The kinds to look among, each as the word for many of them. */
const KINDS: [RuleKind | "section", string][] = [
  ["rule", "Rules terms"],
  ["spell", "Spells"],
  ["creature", "Creatures"],
  ["magic-item", "Magic items"],
  ["class", "Classes"],
  ["feat", "Feats"],
  ["species", "Species"],
  ["background", "Backgrounds"],
  ["weapon", "Weapons"],
  ["armor", "Armor"],
  ["section", "Sections of the book"],
];

/** A section with more than this many headings under it shows them as a list to pick from, not as one long page. */
const READ_WHOLE = 24;

const sectionAt = (id: string): string => href.rulebook(`section/${id}`);
const entryAt = (id: string): string => href.rulebook(`entry/${id}`);

// ---- the credit ------------------------------------------------------------------------

let known: Promise<RulebookInfo> | null = null;
/** What the book is. Asked for once: it does not change while the app runs. */
function bookInfo(): Promise<RulebookInfo> {
  known ??= api.rulebook().catch((err: unknown) => {
    known = null;
    throw err;
  });
  return known;
}

/** The credit line the book's licence asks for, as the book words it. Shown wherever the book is. */
export function Credit() {
  const [info, setInfo] = useState<RulebookInfo | null>(null);
  useEffect(() => {
    let gone = false;
    bookInfo()
      .then((i) => {
        if (!gone) setInfo(i);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, []);
  if (!info) return null;
  return (
    <p className="fine rule-credit" data-rule-credit>
      {info.attribution}
    </p>
  );
}

// ---- the book's text -----------------------------------------------------------------------

/** The book's text with its bold and italic, and nothing else read into it. */
function Inline({ text }: { text: string }): ReactNode {
  const lines = text.split("\n");
  return lines.map((line, n) => (
    <Fragment key={n}>
      {n > 0 && <br />}
      {line.split(/(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, i) => {
        if (part.startsWith("***") && part.endsWith("***") && part.length > 6) {
          return (
            <b key={i}>
              <i>{part.slice(3, -3)}</i>
            </b>
          );
        }
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <b key={i}>{part.slice(2, -2)}</b>;
        if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <i key={i}>{part.slice(1, -1)}</i>;
        return <Fragment key={i}>{part.replace(/\\([*_\\])/g, "$1")}</Fragment>;
      })}
    </Fragment>
  ));
}

/** `titled` is the name the page already carries as its title, so it is not said twice. */
function StatBlock({ block: b, titled }: { block: RuleStatBlock; titled?: string }) {
  return (
    <div className="rule-stat">
      {b.name !== titled && <h4 className="rule-stat-name">{b.name}</h4>}
      <p className="fine">{b.meta}</p>
      <dl className="facts-list">
        {b.fields.map((f) => (
          <Fragment key={f.label}>
            <dt>{f.label}</dt>
            <dd>
              <Inline text={f.value} />
            </dd>
          </Fragment>
        ))}
      </dl>
      <div className="rule-table-wrap">
        <table className="rule-table">
          <thead>
            <tr>
              <th scope="col"> </th>
              {ABILITIES.map((a) => (
                <th key={a} scope="col">
                  {a.toUpperCase()}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(["score", "mod", "save"] as const).map((row) => (
              <tr key={row}>
                <th scope="row">{row === "score" ? "Score" : row === "mod" ? "Modifier" : "Save"}</th>
                {ABILITIES.map((a) => {
                  const n = b.abilities[a][row];
                  return <td key={a}>{row === "score" ? n : n < 0 ? `−${Math.abs(n)}` : `+${n}`}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {b.sections.map((s) => (
        <div key={s.title} className="rule-stat-part">
          <h4>{s.title}</h4>
          {s.intro && (
            <p>
              <Inline text={s.intro} />
            </p>
          )}
          {s.entries.map((e) => (
            <p key={e.name}>
              <b>
                <i>{e.name}.</i>
              </b>{" "}
              <Inline text={e.text} />
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}

/** The book's own blocks, as the Rule book page draws them. Whoever shows them shows the credit with them. */
export function Blocks({ blocks, titled }: { blocks: RuleBlock[]; titled?: string }) {
  return (
    <>
      {blocks.map((b, i) => {
        if (b.type === "p") {
          return (
            <p key={i}>
              <Inline text={b.text} />
            </p>
          );
        }
        if (b.type === "list") {
          const items = b.items.map((item, n) => (
            <li key={n}>
              <Inline text={item} />
            </li>
          ));
          return b.ordered ? (
            <ol key={i} className="rule-list" start={b.start ?? 1}>
              {items}
            </ol>
          ) : (
            <ul key={i} className="rule-list">
              {items}
            </ul>
          );
        }
        if (b.type === "props") {
          return (
            <dl key={i} className="facts-list">
              {b.items.map((item) => (
                <Fragment key={item.label}>
                  <dt>{item.label}</dt>
                  <dd>
                    <Inline text={item.value} />
                  </dd>
                </Fragment>
              ))}
            </dl>
          );
        }
        if (b.type === "table") {
          return (
            <div key={i} className="rule-table-wrap">
              <table className="rule-table">
                {b.title && <caption>{b.title}</caption>}
                {b.columns.length > 0 && (
                  <thead>
                    {b.spanning && b.spanning.length > 0 && (
                      <tr>
                        {b.columns.map((_, c) => {
                          const span = b.spanning?.find((s) => s.from === c);
                          if (span) {
                            return (
                              <th key={c} scope="colgroup" colSpan={span.to - span.from + 1}>
                                {span.text}
                              </th>
                            );
                          }
                          return b.spanning?.some((s) => c > s.from && c <= s.to) ? null : <th key={c} />;
                        })}
                      </tr>
                    )}
                    <tr>
                      {b.columns.map((c, n) => (
                        <th key={n} scope="col">
                          <Inline text={c} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                )}
                <tbody>
                  {b.rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, c) => (
                        <td key={c}>
                          <Inline text={cell} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {b.notes?.map((note, n) => (
                <p key={n} className="fine">
                  <Inline text={note} />
                </p>
              ))}
            </div>
          );
        }
        if (b.type === "sidebar") {
          return (
            <aside key={i} className="rule-aside">
              <h4>{b.title}</h4>
              <Blocks blocks={b.blocks} />
            </aside>
          );
        }
        return <StatBlock key={i} block={b} titled={titled} />;
      })}
    </>
  );
}

/** One section: where it is in the book, its own text, and what is under it. */
function SectionView({ view, statBlock }: { view: RuleSectionView; statBlock?: RuleStatBlock }) {
  const { section, path, below } = view;
  const up = path.slice(0, -1);
  // An entry that is one stat block among several under a heading shows only its own.
  const own = statBlock ? section.blocks.filter((b) => b.type !== "statblock" || b === statBlock || b.name === statBlock.name) : section.blocks;
  const headings = below.length > READ_WHOLE;
  return (
    <article className="rule-text" data-rule-section={section.id}>
      <p className="fine rule-path">
        <a href={href.rulebook()}>The rule book</a>
        {up.map((p) => (
          <Fragment key={p.id}>
            {", "}
            <a href={sectionAt(p.id)}>{p.title}</a>
          </Fragment>
        ))}
      </p>
      <h1>{statBlock ? statBlock.name : section.title}</h1>
      <Blocks blocks={own} titled={statBlock?.name} />
      {!statBlock && headings && (
        <nav className="rule-below" aria-label={`Under ${section.title}`}>
          {below.map((s) => (
            <a key={s.id} href={sectionAt(s.id)} data-level={s.level - section.level}>
              {s.title}
            </a>
          ))}
        </nav>
      )}
      {!statBlock && !headings && below.map((s) => <Below key={s.id} section={s} depth={s.level - section.level} />)}
      <p className="fine">
        Page {section.page} of the book{section.chapter && section.chapter !== section.title ? `, in ${section.chapter}` : ""}.
      </p>
    </article>
  );
}

function Below({ section, depth }: { section: RuleSection; depth: number }) {
  const title = <a href={sectionAt(section.id)}>{section.title}</a>;
  return (
    <section className="rule-part">
      {depth <= 1 ? <h2>{title}</h2> : depth === 2 ? <h3>{title}</h3> : <h4>{title}</h4>}
      <Blocks blocks={section.blocks} />
    </section>
  );
}

// ---- the page --------------------------------------------------------------------------------

/**
 * `at` is where in the book the address points: nothing for the front of it,
 * "section/<id>" for a heading, "entry/<id>" for a spell, a creature and the like.
 */
export function RulebookPage({ at }: { at: string }) {
  const [kind, id] = at.startsWith("section/") ? ["section", at.slice(8)] : at.startsWith("entry/") ? ["entry", at.slice(6)] : ["front", ""];
  useEffect(() => {
    document.title = "The rule book, Cerberus";
    return () => {
      document.title = "Cerberus";
    };
  }, []);
  return (
    <main className="page rule-page">
      {kind === "front" && <Front />}
      {kind === "section" && <Section key={id} id={id!} />}
      {kind === "entry" && <Entry key={id} id={id!} />}
      <Credit />
    </main>
  );
}

function useLoaded<T>(load: () => Promise<T>): { value: T | null; error: string | null } {
  const [value, setValue] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    load()
      .then((v) => {
        if (!gone) setValue(v);
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
    // Each view is mounted afresh for its own address, so this runs once.
  }, []);
  return { value, error };
}

function Missing({ error }: { error: string }) {
  return (
    <Notice>
      <p>{error}</p>
      <p>
        <a href={href.rulebook()}>Back to the front of the rule book</a>
      </p>
    </Notice>
  );
}

function Section({ id }: { id: string }) {
  const { value, error } = useLoaded<RuleSectionView>(() => api.rulebookSection(id));
  if (error) return <Missing error={error} />;
  if (!value) return <Loading what="that part of the rule book" />;
  return <SectionView view={value} />;
}

function Entry({ id }: { id: string }) {
  const { value, error } = useLoaded<RuleEntryView>(() => api.rulebookEntry(id));
  if (error) return <Missing error={error} />;
  if (!value) return <Loading what="that part of the rule book" />;
  return <SectionView view={value.at} statBlock={value.statBlock} />;
}

function Front() {
  const { value: info, error } = useLoaded<RulebookInfo>(bookInfo);
  const [q, setQ] = useState(() => sessionStorage.getItem("cerberus.rulebook.q") ?? "");
  const [kind, setKind] = useState<RuleKind | "section" | "">("");
  const [hits, setHits] = useState<RuleHit[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  // What was looked up is still there when you come back from reading one of the results.
  useEffect(() => {
    try {
      sessionStorage.setItem("cerberus.rulebook.q", q);
    } catch {
      // Storage can be full or switched off. Looking things up still works.
    }
    const wanted = q.trim();
    if (wanted.length < 2) {
      setHits(null);
      setSearchError(null);
      return;
    }
    let gone = false;
    const timer = window.setTimeout(() => {
      api
        .rulebookSearch(wanted, kind || undefined)
        .then((found) => {
          if (gone) return;
          setHits(found);
          setSearchError(null);
        })
        .catch((err: unknown) => {
          if (!gone) setSearchError(messageOf(err));
        });
    }, 180);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [q, kind]);

  if (error) return <Notice>{error}</Notice>;
  if (!info) return <Loading what="the rule book" />;
  const c = info.counts;
  const holds = [
    [c.spells, "spells"],
    [c.creatures, "creatures"],
    [c["magic-items"], "magic items"],
    [c.rules, "rules terms"],
  ]
    .filter(([n]) => typeof n === "number" && n > 0)
    .map(([n, word]) => `${n} ${word}`)
    .join(", ");

  return (
    <>
      <div className="page-head">
        <h1>The rule book</h1>
        <p>
          {info.name}, all of it, to look things up in. A world is played by these rules only where you turn that on, on the world's own Rule book
          page.{holds && ` It holds ${holds}.`}
        </p>
      </div>
      <section className="section">
        <div className="form-two">
          <Field label="Look something up">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={200} placeholder="Fireball, grappled, long rest" autoFocus />
          </Field>
          <Field label="Among">
            <select value={kind} onChange={(e) => setKind(e.target.value as RuleKind | "section" | "")}>
              <option value="">Everything</option>
              {KINDS.map(([k, word]) => (
                <option key={k} value={k}>
                  {word}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {searchError && <Notice>{searchError}</Notice>}
        {hits && hits.length === 0 && <p className="muted">Nothing in the rule book goes by that.</p>}
        {hits && hits.length > 0 && (
          <div className="card-list" data-rule-hits>
            {hits.map((h) => (
              <a key={`${h.kind}:${h.id}`} className="list-row" href={h.kind === "section" ? sectionAt(h.id) : entryAt(h.id)}>
                <div className="list-row-main">
                  <div className="list-row-title">
                    {h.name} <span className="badge">{KIND_WORD[h.kind]}</span>
                  </div>
                  <div className="list-row-sub">
                    {h.snippet && <Inline text={h.snippet} />} <span className="rule-where">{h.chapter}, page {h.page}</span>
                  </div>
                </div>
              </a>
            ))}
          </div>
        )}
      </section>
      <section className="section">
        <div className="section-head">
          <h3>The chapters</h3>
        </div>
        <div className="card-list">
          {info.chapters.map((chapter) => (
            <div key={chapter.id} className="rule-chapter">
              <a href={sectionAt(chapter.id)}>{chapter.title}</a>
              {chapter.children.length > 0 && (
                <p className="fine">
                  {chapter.children.map((child, i) => (
                    <Fragment key={child.id}>
                      {i > 0 && ", "}
                      <a href={sectionAt(child.id)}>{child.title}</a>
                    </Fragment>
                  ))}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
