// The worlds Cerberus comes with, as a choice: on the first launch, and
// wherever a new world is made.

import { useEffect, useState } from "react";
import type { KeptCount, StarterInfo, WorldDetail } from "../shared/types.ts";
import { api, messageOf } from "./api.ts";
import { Button, Loading, Notice } from "./ui.tsx";

const some = (n: number, one: string, many: string): string => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** What a starter world holds, as one line. Counts only: nothing here gives anything away. */
function holds(s: StarterInfo): string {
  const parts = [some(s.people, "person", "people"), some(s.places, "place", "places")];
  if (s.plots > 0) parts.push(`${some(s.plots, "plot", "plots")} already moving`);
  if (s.knives + s.cards > 0) parts.push(`${s.knives + s.cards} Knives and chance cards`);
  return `${parts.join(", ")}. First story: ${s.story}.`;
}

/**
 * Pick one of the worlds Cerberus comes with and begin in it. A world with
 * secrets asks whether to keep them: kept, its plots, what its people hide and
 * what is being said go in sealed, so the story can surprise whoever plays it.
 */
export function StarterChoices({ onMade }: { onMade: (world: WorldDetail) => void }) {
  const [starters, setStarters] = useState<StarterInfo[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [kept, setKept] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    api
      .starters()
      .then((r) => !gone && setStarters(r.starters))
      .catch((err: unknown) => !gone && setError(messageOf(err)));
    return () => {
      gone = true;
    };
  }, []);

  const on = starters?.find((s) => s.id === picked);

  async function begin(): Promise<void> {
    if (!on) return;
    setBusy(true);
    setError(null);
    try {
      onMade(await api.createWorld({ starter: on.id, kept: on.secrets && kept }));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  if (!starters) return error ? <Notice>{error}</Notice> : <Loading what="the worlds Cerberus comes with" />;

  return (
    <div className="starters">
      <ul className="starter-list" aria-label="Worlds that come with Cerberus">
        {starters.map((s) => (
          <li key={s.id} className="starter" data-on={s.id === picked || undefined}>
            <button type="button" className="starter-pick" aria-pressed={s.id === picked} onClick={() => setPicked(s.id)}>
              <span className="starter-name">{s.name}</span>
              <span className="starter-kind">{s.kind}</span>
              <span className="starter-line">{s.line}</span>
              <span className="starter-holds">{holds(s)}</span>
            </button>
            {s.id === picked && (
              <div className="starter-begin">
                {s.secrets && (
                  <>
                    <label className="check">
                      <input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} />
                      <span>Keep its secrets from me</span>
                    </label>
                    <p className="fine">
                      {kept
                        ? "Its plots, what its people hide and the truth behind what is being said go in sealed. The story uses all of it and no page shows it, so you find out by playing. Its Knives and chance cards stay in the open: they are what the two heads work from, and yours to change."
                        : "Everything is on the world's pages, to read and to change: its plots, what its people hide and the truth behind what is being said."}
                    </p>
                  </>
                )}
                {error && <Notice>{error}</Notice>}
                <div className="row">
                  <Button look="primary" disabled={busy} onClick={() => void begin()}>
                    {busy ? "Making it…" : `Begin in ${s.name}`}
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One line, on a world made with its secrets kept, that says what is in play and out of sight. */
export function KeptLine({ kept, only }: { kept: KeptCount | null; only?: keyof KeptCount }) {
  if (!kept) return null;
  const words: Record<keyof KeptCount, string> = {
    plots: some(kept.plots, "plot", "plots"),
    hidden: some(kept.hidden, "thing someone hides", "things people hide"),
    talk: some(kept.talk, "piece of talk", "pieces of talk"),
  };
  const all = (Object.keys(words) as (keyof KeptCount)[]).filter((k) => kept[k] > 0 && (!only || only === k)).map((k) => words[k]);
  if (all.length === 0) return null;
  const list = all.length === 1 ? all[0] : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`;
  const one = all.length === 1 && list!.startsWith("1 ");
  return (
    <p className="fine kept-line">
      This world keeps {list} sealed. {one ? "It is" : "They are"} in play and on no page, so that you find out by playing. To see everything, make the world again with its secrets shown.
    </p>
  );
}
