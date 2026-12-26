// Material to start a world from. The player says a line or two, presses
// Suggest (one request to an AI), reads what came back, changes what they
// like, ticks what to keep. Nothing reaches the world until Keep is pressed,
// and then only what is ticked.

import { useState, type FormEvent } from "react";
import { seedCount, SEED_LIMITS, type SeedKept, type SeedSuggestions } from "../../shared/seeds.ts";
import type { WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { useApp, useSettingsHref } from "../App.tsx";
import { Button, Field, Notice } from "../ui.tsx";

type Kind = keyof SeedSuggestions;
const KINDS: Kind[] = ["people", "places", "knives", "cards", "plots"];
const HEAD: Record<Kind, string> = {
  people: "People",
  places: "Places",
  knives: "Knives: one true thing about someone, that could be turned against them",
  cards: "Chance cards: things that could simply happen",
  plots: "Plots: what moves whether or not anyone is in the room",
};

const said = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function keptLine(k: SeedKept): string {
  const parts = [
    k.people && said(k.people, "person", "people"),
    k.places && said(k.places, "place", "places"),
    k.knives && said(k.knives, "Knife", "Knives"),
    k.cards && said(k.cards, "chance card", "chance cards"),
    k.plots && said(k.plots, "plot", "plots"),
  ].filter(Boolean);
  return parts.length > 0 ? `Added to this world: ${parts.join(", ")}.` : "Nothing was added.";
}

export function Start({ world, onChange }: { world: WorldDetail; onChange: (w: WorldDetail) => void }) {
  const { app } = useApp();
  const settings = useSettingsHref();
  const [line, setLine] = useState(world.premise.trim().slice(0, SEED_LIMITS.line));
  const [starts, setStarts] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [got, setGot] = useState<SeedSuggestions | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [kept, setKept] = useState<SeedKept | null>(null);

  if (!app.seeds) {
    return (
      <section className="section" data-start="off">
        <h3>Material to start from</h3>
        <p className="muted">
          This is switched off. Switch it on in <a href={settings}>Settings</a>, under Material to start a world from.
        </p>
      </section>
    );
  }

  const suggest = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setKept(null);
    try {
      const answer = await api.suggestSeeds(world.id, line, starts);
      setGot(answer.suggestions);
      setTicked(new Set());
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const change = <K extends Kind>(kind: K, i: number, patch: Partial<SeedSuggestions[K][number]>) => {
    if (!got) return;
    const list = got[kind].map((item, at) => (at === i ? { ...item, ...patch } : item));
    setGot({ ...got, [kind]: list });
  };
  const key = (kind: Kind, i: number): string => `${kind}:${i}`;
  const tick = (k: string, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(k);
    else next.delete(k);
    setTicked(next);
  };

  const keep = async () => {
    if (!got) return;
    setBusy(true);
    setError(null);
    try {
      const pick = <K extends Kind>(kind: K): SeedSuggestions[K] => got[kind].filter((_, i) => ticked.has(key(kind, i))) as SeedSuggestions[K];
      const answer = await api.keepSeeds(world.id, { people: pick("people"), places: pick("places"), knives: pick("knives"), cards: pick("cards"), plots: pick("plots"), starts });
      setKept(answer.kept);
      onChange(answer.world);
      // What was kept leaves the list. What was not stays, in case it is wanted after all, and so does what
      // could not go in: a Knife left out because its person was not kept can be kept together with them.
      const missed = new Set(answer.kept.missed.map((m) => key(m.kind, got[m.kind].map((_, i) => i).filter((i) => ticked.has(key(m.kind, i)))[m.at] ?? -1)));
      const left = { ...got };
      for (const kind of KINDS) (left[kind] as unknown[]) = got[kind].filter((_, i) => !ticked.has(key(kind, i)) || missed.has(key(kind, i)));
      setGot(seedCount(left) > 0 ? left : null);
      setTicked(new Set());
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const row = (kind: Kind, i: number, title: string, body: React.ReactNode) => (
    <li key={key(kind, i)} className="seed" data-seed={kind}>
      <label className="check">
        <input type="checkbox" checked={ticked.has(key(kind, i))} onChange={(e) => tick(key(kind, i), e.target.checked)} />
        <span>
          <strong>{title}</strong>
        </span>
      </label>
      <div className="seed-body">{body}</div>
    </li>
  );
  const box = (label: string, value: string, set: (v: string) => void, rows = 2) => (
    <Field label={label}>
      <textarea rows={rows} value={value} onChange={(e) => set(e.target.value)} />
    </Field>
  );

  return (
    <section className="section" data-start="on">
      <h3>Material to start from</h3>
      <p className="muted">
        A story goes its own way when the world has something in it: people who want things, places, true things that could be used against someone, things that could simply happen. Say a line or two about this world and
        the AI suggests some. You keep only what you tick. This world has {said(world.people.length, "person", "people")} and {said(world.places.length, "place", "places")} now.
      </p>
      <form className="form" onSubmit={(e) => void suggest(e)}>
        <Field label="A line or two about this world" hint="Where and when it is, what people do there, what is wrong.">
          <textarea rows={3} maxLength={SEED_LIMITS.line} value={line} onChange={(e) => setLine(e.target.value)} />
        </Field>
        <Field label="The world's first day (only needed for plots)" hint="A date, such as 1953-11-02. Leave it empty and no plots are suggested.">
          <input type="text" value={starts} onChange={(e) => setStarts(e.target.value)} />
        </Field>
        <div>
          <Button type="submit" disabled={busy || !line.trim()}>
            {busy && !got ? "Asking the AI" : got ? "Suggest again" : "Suggest"}
          </Button>
          <span className="fine"> One request to the note-taker's AI each time you press it. Nothing is added yet.</span>
        </div>
      </form>

      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      {kept && (
        <Notice kind="ok" onDismiss={() => setKept(null)}>
          <p>{keptLine(kept)}</p>
          {kept.leftOut.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </Notice>
      )}

      {got && (
        <div data-seeds-got>
          {KINDS.filter((kind) => got[kind].length > 0).map((kind) => (
            <div key={kind} className="seed-group">
              <h4>{HEAD[kind]}</h4>
              <ul className="seed-list">
                {kind === "people" &&
                  got.people.map((p, i) =>
                    row(
                      "people",
                      i,
                      p.name,
                      <>
                        {box("In one line", p.summary, (v) => change("people", i, { summary: v }), 1)}
                        {box("How they look", p.look, (v) => change("people", i, { look: v }), 1)}
                        {box("How they talk", p.voice, (v) => change("people", i, { voice: v }), 1)}
                        {box("What they want", p.want, (v) => change("people", i, { want: v }), 1)}
                        {box("What they will not do", p.refuses, (v) => change("people", i, { refuses: v }), 1)}
                      </>,
                    ),
                  )}
                {kind === "places" &&
                  got.places.map((p, i) =>
                    row(
                      "places",
                      i,
                      p.area ? `${p.name}, in ${p.area}` : p.name,
                      box("What a narrator sets a scene from", p.description, (v) => change("places", i, { description: v })),
                    ),
                  )}
                {kind === "knives" &&
                  got.knives.map((k, i) =>
                    row(
                      "knives",
                      i,
                      `On ${k.on}`,
                      box("The Knife", k.text, (v) => change("knives", i, { text: v })),
                    ),
                  )}
                {kind === "cards" &&
                  got.cards.map((c, i) =>
                    row(
                      "cards",
                      i,
                      c.luck === "good" ? "Good luck" : "Bad luck",
                      box("What could happen", c.text, (v) => change("cards", i, { text: v }), 1),
                    ),
                  )}
                {kind === "plots" &&
                  got.plots.map((p, i) =>
                    row(
                      "plots",
                      i,
                      p.title,
                      <p>
                        {p.who} wants: {p.wants} At {p.where}. {p.steps.map((s, n) => `Step ${n + 1}, ${said(s.afterDays, "day", "days")} on: ${s.what}`).join(" ")}
                      </p>,
                    ),
                  )}
              </ul>
            </div>
          ))}
          <div>
            <Button look="primary" disabled={busy || ticked.size === 0} onClick={() => void keep()}>
              {ticked.size === 0 ? "Tick what to keep" : `Keep the ${ticked.size} ticked`}
            </Button>
            <span className="fine"> Keeping asks no AI. What you leave unticked is never added.</span>
          </div>
        </div>
      )}
    </section>
  );
}
