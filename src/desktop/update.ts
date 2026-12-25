// A copy of Cerberus run from its code has to be built again when the code
// changes. Opened from a console, the starter script does that before the
// window exists. Opened from a shortcut there is no console and no starter,
// so the window does it: it looks, says what it is doing, and has the work
// done out of sight.
//
// This file is only the deciding. What "stale" means and how a build is run
// are handed in, so it can be tested without a window or a build.

export interface Stale {
  /** The code now wants different packages than the ones that are fetched. */
  packages: boolean;
  /** The code is newer than what was last built. */
  build: boolean;
}

export type UpdateResult =
  /** Nothing to do: carry on and start. */
  | { kind: "fresh" }
  /** Built again: the app has to start over to run what was built. */
  | { kind: "rebuilt" }
  /** Packages have to be fetched, which cannot be done while the window is open. */
  | { kind: "packages" }
  /** The build was tried and did not finish. */
  | { kind: "failed"; message: string };

export interface UpdateDeps {
  /** False for an installed Cerberus, which is never built on the PC it runs on. */
  fromCode: boolean;
  /** True when this start is already the start after a rebuild, so it never goes round twice. */
  justRebuilt: boolean;
  /** Switched off by whoever starts it (the tests do). */
  off: boolean;
  stale(): Promise<Stale>;
  /** Says what is going on, in the window. */
  tell(what: string): void;
  /** Builds, out of sight. Answers 0 when it worked. */
  build(): Promise<number>;
}

export async function update(deps: UpdateDeps): Promise<UpdateResult> {
  if (!deps.fromCode || deps.off || deps.justRebuilt) return { kind: "fresh" };
  let stale: Stale;
  try {
    stale = await deps.stale();
  } catch {
    // Not being able to look is no reason not to start what is there.
    return { kind: "fresh" };
  }
  if (stale.packages) return { kind: "packages" };
  if (!stale.build) return { kind: "fresh" };
  deps.tell("Getting the new version ready. This takes a few seconds.");
  const code = await deps.build();
  if (code === 0) return { kind: "rebuilt" };
  return { kind: "failed", message: "The new version of Cerberus could not be built. The lines below say why." };
}
