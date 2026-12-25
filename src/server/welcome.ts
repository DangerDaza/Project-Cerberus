// The first launch: whether this PC should be shown it.
//
// A new player is met by three short steps (an AI, a look, a world) in place
// of an empty list. Somebody who already has worlds must never see them:
// their copy opens exactly as it did before this existed. So the question is
// asked once, when Cerberus starts, of the worlds folder itself.
//
//   - There are worlds: this is not a new player. That is written down, and
//     the first launch is never offered on this PC, even if every world is
//     later taken away.
//   - There are none, but some were deleted and can still be put back: those
//     are somebody's worlds too, so this is not a new player either.
//   - There are none, and the first launch has been finished, skipped or
//     switched off: the small starter world is made, as it always was, so
//     there is something to play at once.
//   - There are none, and nobody has been through it: the first launch is
//     waiting. Nothing is made; the world the player picks will be the first.
//
// It stops waiting the moment a world exists, however that came about.

import type { AppDb } from "./db/appdb.ts";
import { STARTER_WORLD } from "./db/starter.ts";
import type { Worlds } from "./db/worlds.ts";

const DONE = "welcome.done";

export class Welcome {
  private readonly app: AppDb;
  private readonly worlds: Worlds;
  private readonly on: boolean;

  /** `on` false is for tests and tools that want a fresh copy to start as it used to. */
  constructor(app: AppDb, worlds: Worlds, on = true) {
    this.app = app;
    this.worlds = worlds;
    this.on = on;
  }

  private done(): boolean {
    return this.app.getSetting<boolean>(DONE, false) === true;
  }

  /** Once, as Cerberus starts. */
  atStart(): void {
    if (this.worlds.ids().length > 0) {
      this.finish();
      return;
    }
    if (this.worlds.deleted().length > 0) this.finish();
    if (this.done() || !this.on) this.worlds.create(STARTER_WORLD, { starter: true });
  }

  /** Whether the first launch should be on the screen now. */
  waiting(): boolean {
    return this.on && !this.done() && this.worlds.ids().length === 0;
  }

  /** It has been gone through, or there is a world: never offer it again. */
  finish(): void {
    if (!this.done()) this.app.setSetting(DONE, true);
  }

  /** "Skip all of this": the PC is left as a fresh copy always was, with the small starter world. */
  skip(): void {
    if (this.worlds.ids().length === 0) this.worlds.create(STARTER_WORLD, { starter: true });
    this.finish();
  }
}
