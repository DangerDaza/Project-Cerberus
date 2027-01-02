// The prompt inspector: what is behind the story's words. What the last reply
// was made from, every request as it was sent, and what it all took. Three
// leaves of one page, each with an address of its own.

import type { ReactNode } from "react";
import type { StorySection } from "../App.tsx";
import "../atlas/atlas.css";

export type Leaf = Extract<StorySection, "reply" | "log" | "time">;

const LEAVES: [Leaf, string][] = [
  ["reply", "The last reply"],
  ["log", "Everything sent"],
  ["time", "Time and cost"],
];

export const isLeaf = (section: StorySection | null): section is Leaf => LEAVES.some(([id]) => id === section);

export function Inspector({ leaf, at, children }: { leaf: Leaf; at: (leaf: Leaf) => string; children: ReactNode }) {
  return (
    <div className="inspector">
      <nav className="inspector-leaves" aria-label="Prompt inspector">
        {LEAVES.map(([id, word]) => (
          <a key={id} href={at(id)} aria-current={id === leaf ? "page" : undefined}>
            {word}
          </a>
        ))}
      </nav>
      {children}
    </div>
  );
}
