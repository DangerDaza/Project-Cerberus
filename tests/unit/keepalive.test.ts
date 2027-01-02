import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { keepIdleOpen } from "../../src/server/keepalive.ts";

// A connection nobody is using: Node closes it after five seconds unless the tests ask for longer.
describe("how long an idle connection stays open", () => {
  it("is Node's own unless it is asked for", () => {
    const server = createServer();
    const usual = server.keepAliveTimeout;
    keepIdleOpen(server, {});
    expect(server.keepAliveTimeout).toBe(usual);
    for (const odd of ["", "soon", "0", "-5"]) {
      keepIdleOpen(server, { CERBERUS_KEEP_ALIVE_MS: odd });
      expect(server.keepAliveTimeout).toBe(usual);
    }
  });

  it("is what was asked for", () => {
    const server = createServer();
    keepIdleOpen(server, { CERBERUS_KEEP_ALIVE_MS: "600000" });
    expect(server.keepAliveTimeout).toBe(600000);
  });
});
