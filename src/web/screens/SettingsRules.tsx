// Settings, Rules: whether this world is played by the rule book, and how
// strictly. It is the biggest choice about a world, so it stands with the
// world's other settings. A world's own species, classes and spells stay on
// its Rule book page.

import { useCallback, useEffect, useState } from "react";
import type { RulebookMode, RulebookWorldView } from "../../shared/rulebook-play.ts";
import { api, messageOf } from "../api.ts";
import { href, useApp } from "../App.tsx";
import { Loading, Notice, ToldPick, type ToldOption } from "../ui.tsx";
import { SwitchRow, useSectionOpen } from "./SettingsRows.tsx";

/** The ways a world can be played, each with all of what it brings. */
export const RULE_MODES: readonly ToldOption<RulebookMode>[] = [
  { id: "off", name: "Without the rule book", about: "Story only. The app keeps no sheets and rolls nothing by the book's rules." },
  {
    id: "light",
    name: "By the rule book: Light",
    about:
      "Ability scores, proficiencies, checks and saving throws against the book's difficulties, Advantage and Disadvantage, and the book's fifteen conditions. It keeps no Hit Points and runs no fights: those belong to Full.",
  },
  {
    id: "full",
    name: "By the rule book: Full",
    about:
      "Everything Light is, and Hit Points as well: each sheet says how many someone has, their Armor Class and what damage they shrug off, and the app keeps count through a story, with falling at 0, Death Saving Throws and dying as the book has them. The narrator is told who is hurt, down or dead, never a number.",
  },
];

export function RulesRows() {
  const { app } = useApp();
  const worldId = app.settingsOf;
  const open = useSectionOpen("rules");
  const [view, setView] = useState<RulebookWorldView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!worldId) return;
    try {
      setView(await api.worldRulebook(worldId));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [worldId]);

  // Read each time the page comes into sight: the world's own Rule book page may have been busy since.
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  if (!worldId) {
    return (
      <div className="set-part" id="settings-rules">
        <p className="muted">There is no world yet. Each world chooses for itself whether it is played by the rule book, so this is set once there is one.</p>
      </div>
    );
  }
  if (!view) {
    return (
      <div className="set-part" id="settings-rules">
        {error ? <Notice>{error}</Notice> : open ? <Loading what="the rule book setting" /> : null}
      </div>
    );
  }

  const set = view.setting;
  const on = set.mode !== "off";
  const full = set.mode === "full";
  const change = (to: Parameters<typeof api.setWorldRulebook>[1]): void => {
    setBusy(true);
    void api
      .setWorldRulebook(worldId, to)
      .then((next) => {
        setView(next);
        setError(null);
      })
      .catch((err: unknown) => setError(messageOf(err)))
      .finally(() => setBusy(false));
  };

  return (
    <div className="set-part" id="settings-rules" data-rules>
      {error && <Notice>{error}</Notice>}
      <div className="set-row">
        <div className="set-body">
          <ToldPick
            label="How this world is played"
            hint="A world is played without the rule book unless you turn it on here. Turned on, the app keeps a sheet for each person and rolls checks by the book's rules, and the narrator has to write what the roll decided. Turned off again, stories go on exactly as they did before, and the sheets are kept for next time."
            options={RULE_MODES}
            value={set.mode}
            disabled={busy}
            onPick={(mode) => change({ mode })}
          />
        </div>
      </div>
      {on && (
        <SwitchRow
          name="The narrator calls for rolls"
          line="The story stops for a roll whenever something uncertain is tried. Off, only you roll."
          more={
            <p>
              When something uncertain is attempted, the narrator stops there, the app rolls, and the narrator goes on from how it came out. It can't be skipped. With this off, a roll is made only when you
              make one, from Roll under the line you write on.
            </p>
          }
          checked={set.narratorAsks}
          disabled={busy}
          onSet={(narratorAsks) => change({ narratorAsks })}
        />
      )}
      {full && (
        <>
          <SwitchRow
            name="The dice may kill your own character"
            line="Off, your character is left unconscious where the book says they die."
            more={
              <p>
                Off, as it starts: where the book says your character dies, they are left unconscious and no longer dying, and the story goes on. On: they die when the book says so. Everyone else dies by the
                book either way.
              </p>
            }
            checked={set.ownMayDie}
            disabled={busy}
            onSet={(ownMayDie) => change({ ownMayDie })}
            input={{ "data-own-may-die": "" }}
          />
          <SwitchRow
            name="Your companions take their own turns in a fight"
            line="Whoever fights beside you decides for themselves. Off, each of their turns waits for you."
            more={
              <p>
                On, as it starts: whoever fights beside you decides for themselves, by the rules and what would help most, and the fight says why. You can take over any of their turns. Off: each of their turns
                waits for you to choose, or to press Let them decide.
              </p>
            }
            checked={set.partyActs}
            disabled={busy}
            onSet={(partyActs) => change({ partyActs })}
            input={{ "data-party-acts": "" }}
          />
          <SwitchRow
            name="An AI settles their close calls"
            line="Picks between two equal moves as that person would. One more request on each such turn."
            more={
              <p>
                Off, as it starts. On: when a companion has two or more moves that are about as good as each other, the AI that does Memory picks the one that person would make. That is one more request, and a
                few seconds more, on each such turn.
              </p>
            }
            checked={set.partyAsks === true}
            disabled={busy}
            onSet={(partyAsks) => change({ partyAsks })}
            input={{ "data-party-asks": "" }}
          />
          <SwitchRow
            name="Enemies think about their turns"
            line="A beast holds its prey and bandits run. Off, they hit whoever struck last."
            more={
              <p>
                On, as it starts: each fights after its own nature. A beast holds on to its prey, a mage picks a target, and bandits run when they are losing. Off: they attack whoever struck them last, and
                never run.
              </p>
            }
            checked={!set.foesPlain}
            disabled={busy}
            onSet={(think) => change({ foesPlain: !think })}
            input={{ "data-foes-think": "" }}
          />
          <SwitchRow
            name="Ranged attacks are harder with an enemy beside you"
            line="A rule of the book that some tables drop."
            more={
              <p>
                On, as the book has it: a bow, a thrown weapon or a spell like Eldritch Blast is rolled with Disadvantage while an enemy who can see the attacker is within 5 feet. Off: it makes no difference,
                for you or for your enemies.
              </p>
            }
            checked={!set.shotsFree}
            disabled={busy}
            onSet={(harder) => change({ shotsFree: !harder })}
            input={{ "data-close-shots": "" }}
          />
        </>
      )}
      <p className="fine set-foot">
        {on ? "Everyone's class, level and sheet are on their own page, under Characters. " : ""}
        This world's own species, subclasses, backgrounds, feats and spells are on its <a href={href.world(worldId, "rulebook")}>Homebrew page</a>, in the Atlas.
      </p>
    </div>
  );
}
