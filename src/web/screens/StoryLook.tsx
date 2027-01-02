// Settings: how a story is drawn, and whether who is in the scene stands beside it.

import { useState } from "react";
import { CHAT_LOOK_NAMES, SCENE_NAMES, type ChatLook, type SceneName, type StoryLook } from "../../shared/storylook.ts";
import { api, messageOf } from "../api.ts";
import { useApp } from "../App.tsx";
import { Notice, ToldPick, type ToldOption } from "../ui.tsx";

const LOOKS: readonly ToldOption<ChatLook>[] = [
  {
    id: "rows",
    name: CHAT_LOOK_NAMES.rows,
    about: "Everyone's words and the edge of their row are in their own colour, with their picture in colour. The buttons stand under the newest reply, and the box you write in stays at the bottom.",
  },
  { id: "cards", name: CHAT_LOOK_NAMES.cards, about: "The same, with each person's words on a card of their own." },
  {
    id: "words",
    name: CHAT_LOOK_NAMES.words,
    about: "No colour but Evil's red and Chaos's blue, pictures as the theme has them, and older lines dimmer. There is no box: you write on the story's next line, and the buttons are under it.",
  },
];

const BEHIND: readonly ToldOption<SceneName>[] = [
  { id: "none", name: SCENE_NAMES.none, about: "The theme's own plain ground." },
  {
    id: "dungeon",
    name: SCENE_NAMES.dungeon,
    about: "A stone hall with burning torches, in pixel art. The words stand on a dark panel that it shows through. With less motion (Accessibility) the fire stands still.",
  },
];

export function StoryLookSection() {
  const { app, setApp } = useApp();
  const look = app.storyLook;
  const [error, setError] = useState<string | null>(null);

  function save(change: Partial<StoryLook>): void {
    setError(null);
    // Shown at once; what the server answers is what stands.
    setApp({ ...app, storyLook: { ...look, ...change } });
    api
      .setStoryLook(change)
      .then(setApp)
      .catch((err: unknown) => {
        setApp(app);
        setError(messageOf(err));
      });
  }

  return (
    <div className="card form">
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      <ToldPick label="How a story is drawn" hint="The same on every device that plays from this PC." options={LOOKS} value={look.chat} onPick={(chat) => save({ chat })} />
      <label className="check">
        <input type="checkbox" checked={look.cast} disabled={look.chat === "words"} onChange={(e) => save({ cast: e.target.checked })} />
        <span>
          Show Cast View{" "}
          <span className="field-hint">Who is in the scene: a column beside the story, or a row of faces over the box on a phone. Only in the Doom Scroll.</span>
        </span>
      </label>
      <ToldPick label="Behind the story" hint="A moving picture behind the words, in every story." options={BEHIND} value={look.scene} onPick={(scene) => save({ scene })} />
    </div>
  );
}
