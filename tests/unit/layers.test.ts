import { beforeEach, describe, expect, it } from "vitest";
import { makeLayers, type Layer, type Layers } from "../../src/web/layers.ts";

/** A browser's history, with moves that arrive a moment after they are asked for, as a real one's do. */
class Browser {
  entries: { at: string; state: unknown }[] = [{ at: "#/before", state: null }, { at: "#/story", state: null }];
  now = 1;
  pressing = true;
  jobs: (() => void)[] = [];
  layers: Layers = makeLayers({
    state: () => this.entries[this.now]!.state,
    at: () => this.entries[this.now]!.at,
    push: (state) => this.push(this.entries[this.now]!.at, state),
    move: (by) => void this.jobs.push(() => this.go(by)),
    touched: () => this.pressing,
    soon: (then) => void this.jobs.push(then),
    later: () => () => undefined,
  });
  push(at: string, state: unknown = null): void {
    this.entries = [...this.entries.slice(0, this.now + 1), { at, state }];
    this.now += 1;
  }
  go(by: number): void {
    if (!this.entries[this.now + by]) return;
    this.now += by;
    this.layers.moved();
  }
  back(): void {
    this.go(-1);
    this.run();
  }
  run(): void {
    while (this.jobs.length > 0) this.jobs.shift()!();
  }
  get at(): string {
    return this.entries[this.now]!.at;
  }
}

describe("Back, and what lies over a page", () => {
  let b: Browser;
  let told: string[];
  /** A layer that goes when it is told to, as a dialog does. */
  const goes = (name: string): Layer => {
    const layer: Layer = {
      back: () => {
        told.push(name);
        b.layers.shut(layer);
      },
    };
    b.layers.open(layer);
    b.run();
    return layer;
  };
  beforeEach(() => {
    b = new Browser();
    told = [];
  });

  it("puts away the layer on top, one at a time, and only then leaves the page", () => {
    goes("panel");
    goes("dialog");
    b.back();
    expect([told, b.at]).toEqual([["dialog"], "#/story"]);
    b.back();
    expect([told, b.at]).toEqual([["dialog", "panel"], "#/story"]);
    b.back();
    expect(b.at).toBe("#/before");
    expect(told).toHaveLength(2);
  });

  it("takes a layer's entry off when it closes any other way, so Back is not pressed for nothing", () => {
    const layer = goes("panel");
    b.layers.shut(layer);
    b.run();
    expect(b.layers.depth()).toBe(0);
    b.back();
    expect([told, b.at]).toEqual([[], "#/before"]);
  });

  it("holds on to a layer that stays, once something is pressed again", () => {
    b.layers.open({ back: () => told.push("stays") });
    b.run();
    b.pressing = false;
    b.back();
    expect([told, b.layers.depth()]).toEqual([["stays"], 0]);
    b.pressing = true;
    b.layers.touched();
    b.run();
    expect(b.layers.depth()).toBe(1);
    b.back();
    expect([told, b.at]).toEqual([["stays", "stays"], "#/story"]);
  });

  it("does not take a page being gone to for Back", () => {
    const layer = goes("panel");
    b.push("#/other");
    b.layers.moved();
    b.run();
    expect(b.layers.depth()).toBe(0);
    b.layers.shut(layer);
    b.run();
    expect([told, b.at]).toEqual([[], "#/other"]);
    // The entry the panel left behind is passed over.
    b.back();
    expect([told, b.at, b.layers.depth()]).toEqual([[], "#/story", 0]);
  });

  it("says when every entry is off", () => {
    const layer = goes("panel");
    b.layers.shut(layer);
    b.layers.settled(() => told.push(`at ${b.layers.depth()}`));
    b.run();
    expect(told).toEqual(["at 0"]);
  });
});
