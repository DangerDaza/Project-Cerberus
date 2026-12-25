// Under the list of who is there when a scene begins: whoever's day has them
// at that place at that hour, and a button that ticks them. It is there only
// when days are switched on and somebody would be, and it ticks nobody by itself.

import { useEffect, useState } from "react";
import { isAt, lineAt, type PersonDay } from "../../shared/days.ts";
import type { Person, Place } from "../../shared/types.ts";
import { api } from "../api.ts";
import { useApp } from "../App.tsx";
import { Button } from "../ui.tsx";
import { listed } from "./words.ts";

export function WouldBeHere({
  worldId,
  places,
  people,
  scene,
  picked,
  onChange,
}: {
  worldId: string;
  places: Place[];
  /** Who can be ticked: everyone but the player's character. */
  people: Person[];
  scene: { place: string; storyTime: string };
  picked: number[];
  onChange: (ids: number[]) => void;
}) {
  const { app } = useApp();
  const [days, setDays] = useState<PersonDay[]>([]);

  useEffect(() => {
    if (!app.days) return;
    // Without the days the form is what it always was, so a failure here says nothing.
    api.days(worldId).then(
      (v) => setDays(v.people),
      () => setDays([]),
    );
  }, [app.days, worldId]);

  if (!app.days) return null;
  const can = new Set(people.map((p) => p.id));
  const would = days.filter((p) => {
    const line = can.has(p.id) && !p.paused && !p.gone ? lineAt(p.lines, scene.storyTime) : null;
    return line !== null && isAt(places, scene.place, line.place);
  });
  if (would.length === 0) return null;
  const missing = would.filter((p) => !picked.includes(p.id));
  return (
    <p className="fine day-would" data-would>
      Their day has {listed(would.map((p) => p.name))} here at this hour.{" "}
      {missing.length > 0 && (
        <Button small onClick={() => onChange([...picked, ...missing.map((p) => p.id)])}>
          {missing.length === 1 ? `Tick ${missing[0]!.name}` : "Tick them"}
        </Button>
      )}
    </p>
  );
}
