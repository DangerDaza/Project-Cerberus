// Two ports side by side that nothing on this machine is using.
//
// The tests that start a Cerberus of their own count upwards from a port of
// their own. Those numbers lie in the range the system also hands to outgoing
// connections, so now and then one is taken for a minute, and the door for
// other devices then says so instead of opening. A taken pair is stepped over.

import { createServer } from "node:net";

function free(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
}

/** The first port from `from` upwards, two at a time, that is free together with the one after it. */
export async function freePair(from: number): Promise<number> {
  for (let port = from; port < from + 40; port += 2) {
    if ((await free(port)) && (await free(port + 1))) return port;
  }
  throw new Error(`No two free ports side by side from ${from} upwards.`);
}
