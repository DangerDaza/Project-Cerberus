import type { Server } from "node:http";

/**
 * How long a connection nobody is using stays open. Node closes one after five
 * seconds, which suits the app: a browser quietly asks again on a fresh one.
 * A program that does not (the browser tests' own requests, which come seconds
 * apart) loses the request it sends in the moment the server closes, as
 * "read ECONNRESET". CERBERUS_KEEP_ALIVE_MS asks for longer; the tests set it.
 */
export function keepIdleOpen(server: Server, env: NodeJS.ProcessEnv = process.env): void {
  const asked = Number(env.CERBERUS_KEEP_ALIVE_MS);
  if (!Number.isFinite(asked) || asked <= 0) return;
  server.keepAliveTimeout = asked;
}
