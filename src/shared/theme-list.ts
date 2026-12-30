// The themes that ship: the look Cerberus starts with, and eleven others.
//
// Each is its own thing, not another one in another tint: its
// own face, its own sizes and room, its own weight of line. What they share
// is what every theme must keep: the words can be read, and red is still
// plainly Evil's and blue plainly Chaos's (tests/unit/themes.test.ts measures
// every one).

import { BLACK, greysFor, type Theme } from "./themes.ts";

/** A theme from a ground, the strongest colour of its words, and whatever else it does differently. */
function theme(id: string, name: string, about: string, ground: string, ink: string, rest: Partial<Theme>): Theme {
  return { ...BLACK, ...greysFor(ground, ink), ground, ...rest, id, name, about };
}

/** The look Cerberus starts with: the front page carried on through every page. */
export const BLOCK: Theme = theme("block", "Block letters", "The front page, everywhere. Headings in red blocks, tall capitals on the buttons, cream words on black. The look Cerberus starts with.", "#050202", "#f3e7da", {
  headFace: "league",
  headSize: 27,
  indexSize: 25,
  headWeight: 400,
  headCase: "upper",
  headTrack: 45,
  faceShape: "square",
  faceSize: 48,
  dress: "block",
});

export const THEMES: readonly Theme[] = [
  BLOCK,
  BLACK,

  theme("ash", "Ash", "Black, turned down. Charcoal and softer greys, with a little more air between the lines.", "#171717", "#d2d2d2", {
    storyLead: 1.66,
    lead: 1.6,
    row: 19,
    gap: 28,
    evil: "#ff5b47",
    chaos: "#6acbff",
  }),

  theme("teletype", "Teletype", "A terminal. Every letter one width, pale green on black, a prompt where you write.", "#050906", "#b9efc3", {
    face: "jetbrains",
    size: 15,
    storySize: 15.5,
    small: 13,
    headSize: 15,
    indexSize: 15,
    nameSize: 15,
    lead: 1.6,
    storyLead: 1.68,
    strong: 700,
    headWeight: 700,
    headCase: "upper",
    headTrack: 60,
    column: 660,
    row: 15,
    mark: ">",
    faceShape: "square",
    faceSize: 44,
    evil: "#ff5543",
    chaos: "#5cc6ff",
  }),

  theme("candle", "Candle", "Warm dark, cream words, a book face. For long nights.", "#130f0b", "#eadcc0", {
    face: "newsreader",
    size: 18,
    storySize: 19.5,
    small: 15,
    headSize: 27,
    indexSize: 23,
    nameSize: 16,
    lead: 1.55,
    storyLead: 1.62,
    strong: 650,
    headWeight: 500,
    column: 600,
    gap: 28,
    row: 18,
    para: 12,
    caret: "bar",
    mark: "—",
    evil: "#ff5c47",
    chaos: "#6ccaff",
  }),

  theme("vigil", "Vigil", "Gothic. Black letter headings over an old book face, on a cold black.", "#0a090c", "#e6e1d8", {
    face: "garamond",
    headFace: "grenze",
    size: 19.5,
    storySize: 21,
    small: 15.5,
    headSize: 34,
    indexSize: 27,
    nameSize: 17,
    lead: 1.5,
    storyLead: 1.52,
    strong: 700,
    headWeight: 500,
    headTrack: 10,
    column: 610,
    caret: "under",
    mark: "†",
    evil: "#ff4636",
    chaos: "#6cc6ff",
  }),

  theme("iron", "Iron", "Slab letters and heavy lines on gunmetal, like the plate on a machine.", "#121416", "#d8dcdf", {
    face: "bitter",
    size: 16.5,
    storySize: 17.5,
    small: 13.5,
    headSize: 22,
    indexSize: 20,
    nameSize: 14.5,
    strong: 700,
    headWeight: 800,
    headCase: "upper",
    headTrack: 40,
    rule: 2,
    underline: 2,
    column: 640,
    faceShape: "square",
    faceSize: 50,
    mark: "/",
    evil: "#ff5644",
    chaos: "#62c6ff",
  }),

  theme("narrow", "Narrow", "Tall, tight letters in a slim column, with headings that shout. Made for a phone as much as a desk.", "#0c0c0c", "#e8e8e8", {
    face: "sofia",
    size: 19,
    storySize: 21,
    small: 16,
    headSize: 38,
    indexSize: 28,
    nameSize: 18,
    lead: 1.4,
    storyLead: 1.42,
    strong: 700,
    headWeight: 800,
    headCase: "upper",
    headTrack: 10,
    column: 480,
    gap: 24,
    row: 14,
    para: 8,
    caret: "bar",
    mark: "·",
    faceSize: 40,
  }),

  {
    ...theme("clear", "Clear", "As easy to read as it gets: big letters made for tired eyes, white on black, and nothing fades far.", "#000000", "#ffffff", {
      face: "atkinson",
      size: 20,
      storySize: 21,
      small: 16.5,
      headSize: 26,
      indexSize: 24,
      nameSize: 18,
      lead: 1.6,
      storyLead: 1.65,
      strong: 700,
      headWeight: 700,
      youWeight: 600,
      rule: 2,
      underline: 2,
      column: 680,
      row: 19,
      faceSize: 52,
      evil: "#ff6e5a",
      chaos: "#7fd4ff",
    }),
    // Older words stay strong: the faintest of them still stands off the ground by more than 7 to 1.
    text: ["#ffffff", "#ececec", "#d9d9d9", "#c6c6c6", "#b4b4b4", "#a8a8a8"],
    hair: "#4d4d4d",
    edge: "#8c8c8c",
  },

  theme("bone", "Bone", "Light. Warm paper and dark ink in a book face.", "#f0eadd", "#1d1a15", {
    face: "literata",
    size: 17,
    storySize: 18.5,
    small: 14,
    headSize: 25,
    indexSize: 22,
    nameSize: 15.5,
    lead: 1.6,
    storyLead: 1.68,
    strong: 700,
    headWeight: 600,
    column: 610,
    row: 18,
    para: 12,
    caret: "bar",
    mark: "—",
    evil: "#b3200f",
    chaos: "#0f62b8",
  }),

  theme("concrete", "Concrete", "Light and hard. Black on grey, wide heavy headings, thick lines, square faces.", "#e8e8e5", "#0b0b0b", {
    face: "archivo",
    size: 16.5,
    storySize: 17.5,
    small: 13.5,
    headSize: 34,
    indexSize: 20,
    nameSize: 15,
    weight: 420,
    strong: 750,
    headWeight: 850,
    headStretch: 118,
    headCase: "upper",
    headTrack: -10,
    rule: 2,
    underline: 2,
    column: 640,
    gap: 28,
    faceShape: "square",
    faceSize: 52,
    mark: "+",
    evil: "#bd1d0b",
    chaos: "#0d5cb3",
  }),

  theme("carbon", "Carbon", "A typewriter on pale paper. Every letter one width, an underline that waits where you write.", "#e6e3dc", "#24231f", {
    face: "courier",
    size: 17,
    storySize: 18,
    small: 13.5,
    headSize: 17,
    indexSize: 18,
    nameSize: 17,
    lead: 1.55,
    storyLead: 1.6,
    strong: 700,
    headWeight: 700,
    youWeight: 400,
    headCase: "upper",
    headTrack: 80,
    column: 664,
    caret: "under",
    mark: ">",
    faceShape: "square",
    evil: "#b5210f",
    chaos: "#0f5fb0",
  }),
];

/** A theme that ships, by its id. */
export function shipped(id: string): Theme | undefined {
  return THEMES.find((t) => t.id === id);
}

/** The theme that is on: the chosen one if it still exists, among those that ship and those made here, and the one Cerberus starts with if not. */
export function themeOf(look: { chosen: string; own: readonly Theme[] }): Theme {
  return shipped(look.chosen) ?? look.own.find((t) => t.id === look.chosen) ?? BLOCK;
}
