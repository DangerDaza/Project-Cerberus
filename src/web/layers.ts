// A phone's own Back, and everything that lies over a page.
//
// A dialog lies over the page it was opened from, and Back is expected to put
// the dialog away, not to leave the page under it. The browser only knows
// Back as "the entry before this one", so each layer that is open has an entry
// of its own: the same address, with how deep it is written on it. Back takes
// one entry off, and the layer on top is told. A layer put away any other way
// (Close, Esc, Save) has its entry taken off again.
//
// The one rule is that the depth written on the entry the browser stands at
// comes to match the number of layers open. `settle` sees to that, a moment
// after anything has changed, so a dialog that closes as another opens costs
// nothing, and a layer that would not go when Back was pressed gets its entry
// again.
//
// Browsers skip entries a page made without being touched, so one is only made
// during a press or a key. A layer that opened by itself waits for the next.
//
// Pure: the browser is handed in, so the tests can stand in for it.

/** The little of a browser this needs. */
export interface Trail {
  /** What is written on the entry the browser stands at. */
  state(): unknown;
  /** The address it stands at, as far as pages go. */
  at(): string;
  push(state: Mark): void;
  move(by: number): void;
  /** Whether the player is pressing something now. */
  touched(): boolean;
  /** Runs this once whatever is going on now is over. */
  soon(then: () => void): void;
  /** Runs this after a while. Answers how to call it off. */
  later(then: () => void): () => void;
}

export interface Mark {
  layer: number;
}

export interface Layer {
  /** Back was pressed while this one was on top. It puts itself away, or stays. */
  back: () => void;
}

export interface Layers {
  open(layer: Layer): void;
  shut(layer: Layer): void;
  /** The browser moved to another entry. */
  moved(): void;
  /** The player pressed something: entries that waited for that can be made. */
  touched(): void;
  /** How deep the entry the browser stands at is. 0 for a page itself. */
  depth(): number;
  /** Whether the browser is on its way to an entry this asked for. */
  moving(): boolean;
  /** Runs this once every entry of a layer that is gone has been taken off. */
  settled(then: () => void): void;
}

export function makeLayers(trail: Trail): Layers {
  const all: { layer: Layer; at: string }[] = [];
  /** The layers of the page the browser is at. One left behind stays on the screen until the new page is drawn, and is not that page's. */
  const open = (): Layer[] => all.filter((l) => l.at === trail.at()).map((l) => l.layer);
  let page = trail.at();
  let asked = false;
  /** Set while the browser is on its way to an entry this asked for. */
  let calledOff: (() => void) | null = null;
  const waiting: (() => void)[] = [];

  const depth = (): number => {
    const mark = trail.state() as Partial<Mark> | null;
    return typeof mark?.layer === "number" && mark.layer > 0 ? mark.layer : 0;
  };

  function arrived(): void {
    calledOff?.();
    calledOff = null;
  }

  function settle(): void {
    asked = false;
    if (calledOff) return;
    const now = depth();
    if (now > open().length) {
      // A browser that has nowhere to go says nothing at all, so this is not waited for without end.
      calledOff = trail.later(() => {
        calledOff = null;
        for (const then of waiting.splice(0)) then();
      });
      trail.move(open().length - now);
      return;
    }
    if (now < open().length && trail.touched()) for (let d = now + 1; d <= open().length; d++) trail.push({ layer: d });
    for (const then of waiting.splice(0)) then();
  }

  function ask(): void {
    if (asked) return;
    asked = true;
    trail.soon(settle);
  }

  return {
    open(layer) {
      all.push({ layer, at: trail.at() });
      ask();
    },
    shut(layer) {
      const i = all.findIndex((l) => l.layer === layer);
      if (i < 0) return;
      all.splice(i, 1);
      ask();
    },
    moved() {
      const ours = calledOff !== null;
      arrived();
      const samePage = trail.at() === page;
      page = trail.at();
      if (!ours && samePage && depth() < open().length) open().at(-1)!.back();
      ask();
    },
    touched() {
      if (depth() < open().length) ask();
    },
    depth,
    moving: () => calledOff !== null,
    settled(then) {
      waiting.push(then);
      ask();
    },
  };
}
