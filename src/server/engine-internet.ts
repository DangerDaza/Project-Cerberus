// The one switch for the internet that Cerberus's built-in models share.
//
// Search by meaning and Cerberus's own voice are run by the same engine, and
// that engine has a single switch for whether it may ask the internet for a
// model's files. It reads the switch anew for every file it looks for. Each
// part used to set the switch for itself: open for its own download, shut for
// a start from files that were already here, and shut again when it was done.
// So one part starting its model in the first seconds of the other's download
// shut the switch under it, and the download failed.
//
// Here the switch is counted and not set. It is open while at least one
// download that someone started is running, and it is shut the moment the last
// of them is over, however it ended. A part that starts a model from files
// that are here says so with every file it asks for (`local_files_only`),
// which the engine obeys whatever the switch says. So nothing waits for
// anything, and nothing that was not asked for is fetched.

/** The part of the engine's settings that says whether it may ask the internet. */
export interface EngineInternet {
  allowRemoteModels: boolean;
}

/** How many downloads are running, for each engine. There is one engine; tests have their own. */
const downloads = new WeakMap<EngineInternet, number>();

/** Runs a download that someone started. The engine may ask the internet until it is over, and no longer unless another is still running. */
export async function whileDownloading<T>(env: EngineInternet, work: () => Promise<T>): Promise<T> {
  downloads.set(env, (downloads.get(env) ?? 0) + 1);
  env.allowRemoteModels = true;
  try {
    return await work();
  } finally {
    const left = Math.max(0, (downloads.get(env) ?? 1) - 1);
    downloads.set(env, left);
    if (left === 0) env.allowRemoteModels = false;
  }
}

/**
 * Before a model is started from files that are here: the internet is shut,
 * unless a download someone started is running right now. That download keeps
 * the switch; this start asks only for files that are here either way.
 */
export function shutUnlessDownloading(env: EngineInternet): void {
  if ((downloads.get(env) ?? 0) === 0) env.allowRemoteModels = false;
}
