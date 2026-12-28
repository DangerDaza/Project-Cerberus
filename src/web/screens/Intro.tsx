// The front page: what Cerberus opens on. The name, one button that
// goes back to the story you were in, and along the bottom the words for
// everywhere else. Those lead to the pages as they are everywhere in the app.
//
// It has its own few colours (--intro-* in styles.css) and looks the same in
// every theme. The name is drawn (src/web/intro), on two lines where the screen
// is upright.

import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { go, href, rootWords, useApp } from "../App.tsx";
import { FullWord } from "../full.tsx";
import { newCharacter } from "../newCharacter.ts";
import texture from "../intro/texture.webp";
import word from "../intro/word.svg";
import wordTall from "../intro/word-tall.svg";

export function Intro() {
  const { app, refreshApp } = useApp();
  const last = app.lastPlayed;
  const [left, setLeft] = useState<string | null>(null);

  // Coming back here from a story, what was last played has moved on.
  useEffect(() => {
    void refreshApp();
  }, [refreshApp]);

  // Which story that is, said over the button. The button works without it.
  const worldId = last?.worldId;
  const storyId = last?.storyId;
  useEffect(() => {
    setLeft(null);
    if (!worldId) return;
    let gone = false;
    api.world(worldId).then(
      (world) => {
        const story = world.stories.find((s) => s.id === storyId);
        if (!gone && story) setLeft(`${story.title}, in ${world.name}`);
      },
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [worldId, storyId]);

  return (
    <div className="intro">
      <img className="intro-art" src={texture} alt="" />
      <div className="intro-top">
        <FullWord />
      </div>
      <main className="intro-main">
        <h1>
          <picture>
            <source media="(max-aspect-ratio: 1/1)" srcSet={wordTall} />
            <img src={word} alt="Cerberus" />
          </picture>
        </h1>
        <p className="intro-left">{last ? left : "No story has been played yet."}</p>
        <button type="button" className="intro-go" onClick={() => go(last ? href.story(last.worldId, last.storyId) : href.worlds())}>
          {last ? "Continue where you left off" : "Choose a world"}
        </button>
        {last && (
          <button type="button" className="intro-go intro-new" onClick={() => newCharacter(last.worldId)}>
            New character
          </button>
        )}
      </main>
      <nav className="intro-words" aria-label="Cerberus">
        {rootWords(null, app.phoneLink)
          .flat()
          .filter((w) => w.to !== href.intro())
          .map((w) => (
            <a key={w.to} href={w.to}>
              {w.word}
              {w.note && <small> {w.note}</small>}
            </a>
          ))}
      </nav>
    </div>
  );
}
