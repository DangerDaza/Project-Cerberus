// The outside door's port. It is a second port, apart from the one the PC's
// own browser uses, so the two can never be mixed up: whatever arrives here
// is from outside and has to sign in, whatever its headers claim.
//
// The port listens on this PC only (127.0.0.1). Nothing on the home network
// or the internet can reach it directly. The tunnel can, because it is a
// program running on this PC.

import type { Server } from "node:http";
import { serve } from "@hono/node-server";
import type { Door } from "./remote.ts";
import { keepIdleOpen } from "../keepalive.ts";

type Fetch = (request: Request) => Response | Promise<Response>;

export class OutsideDoor implements Door {
  readonly port: number;
  private readonly fetch: Fetch;
  private server: Server | null = null;

  constructor(opts: { fetch: Fetch; port: number }) {
    this.fetch = opts.fetch;
    this.port = opts.port;
  }

  open(): Promise<string> {
    if (this.server) return Promise.resolve("");
    return new Promise((resolve) => {
      const server = serve({ fetch: this.fetch, port: this.port, hostname: "127.0.0.1" }) as Server;
      keepIdleOpen(server);
      server.once("listening", () => {
        this.server = server;
        resolve("");
      });
      server.once("error", (err: NodeJS.ErrnoException) => {
        resolve(
          err.code === "EADDRINUSE"
            ? `Port ${this.port} is already in use on this PC, so the door for other devices can't open. Close the program that uses it, or pick another port by setting CERBERUS_OUTSIDE_PORT, then start Cerberus again.`
            : `The door for other devices couldn't open: ${err.message}`,
        );
      });
    });
  }

  close(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (!server) return Promise.resolve();
    return new Promise((resolve) => {
      server.close(() => resolve());
      // Screens that are still listening would keep it open for ever.
      server.closeAllConnections();
    });
  }
}
