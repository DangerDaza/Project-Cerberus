// The rule book's own words, opened in place: a section of it, or a creature's
// stat block, asked for when someone wants to read it and kept from then on.

import { Fragment, useEffect, useState } from "react";
import type { RuleBlock, RuleSection } from "../../shared/rulebook.ts";
import { api, messageOf } from "../api.ts";
import { Notice } from "../ui.tsx";
import { Blocks, Credit } from "./RulebookPage.tsx";

interface Read {
  title: string;
  page: number;
  blocks: RuleBlock[];
  below: RuleSection[];
}

const kept = new Map<string, Promise<Read>>();
function readBook(what: { section: string } | { creature: string }): Promise<Read> {
  const key = "section" in what ? what.section : what.creature;
  const had = kept.get(key);
  if (had) return had;
  const asked: Promise<Read> =
    "section" in what
      ? api.rulebookSection(what.section).then((v) => ({ title: v.section.title, page: v.section.page, blocks: v.section.blocks, below: v.below }))
      : api.rulebookEntry(what.creature).then((v) => ({ title: v.entry.name, page: v.entry.page, blocks: v.statBlock ? [v.statBlock] : v.at.section.blocks, below: [] }));
  // One of the world's own can be brought in anew, and another world has others.
  if (key.startsWith("own-spell:")) return asked;
  kept.set(key, asked);
  // One that failed is asked for again the next time.
  asked.catch(() => kept.delete(key));
  return asked;
}

/** A section of the book as it is now: null while it is on its way. */
export function useBook(section: string): { read: Read | null; error: string | null } {
  const [read, setRead] = useState<Read | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    readBook({ section })
      .then((r) => {
        if (!gone) setRead(r);
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, [section]);
  return { read, error };
}

/** What the book prints in a section, or a creature's stat block, with the credit it asks for. */
export function BookWords({ section, creature, under }: { section?: string; creature?: string; /** With what is printed under it as well. */ under?: boolean }) {
  const [read, setRead] = useState<Read | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    readBook(section ? { section } : { creature: creature ?? "" })
      .then((r) => {
        if (!gone) setRead(r);
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, [section, creature]);
  if (error) return <Notice>{error}</Notice>;
  if (!read) return <p className="muted">Opening the rule book...</p>;
  return (
    <div className="rule-text" data-book-words={section ?? creature}>
      <p className="fine">
        {read.page > 0 ? `${read.title}, page ${read.page} of the rule book.` : `${read.title}, a spell of this world's own.`}
      </p>
      <Blocks blocks={read.blocks} titled={creature ? read.title : undefined} />
      {under &&
        read.below.map((s) => (
          <Fragment key={s.id}>
            <h4>{s.title}</h4>
            <Blocks blocks={s.blocks} />
          </Fragment>
        ))}
      {read.page > 0 && <Credit />}
    </div>
  );
}
