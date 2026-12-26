// Stands in for Cloudflare's tunnel program in tests. It opens no tunnel. It
// prints the kind of lines the real program prints, with a made-up address,
// and then stays alive until it is stopped.
//
// STANDIN_TUNNEL chooses how it behaves:
//   (not set)  prints an address
//   fail       says it could not reach Cloudflare and stops
//   config     complains about a config file and stops
//   silent     prints nothing at all
//   args       says what it was started with and stops

const mode = process.env.STANDIN_TUNNEL ?? "";
const say = (line) => process.stderr.write(`2026-01-01T00:00:00Z ${line}\n`);

if (mode === "fail") {
  say("ERR failed to request quick Tunnel: no such host");
  process.exit(1);
}
if (mode === "config") {
  say("ERR quick tunnels are not supported while a config.yml file is present in the .cloudflared directory");
  process.exit(1);
}
if (mode === "args") {
  say(`ERR started with: ${process.argv.slice(2).join(" ")}`);
  process.exit(1);
}
if (mode !== "silent") {
  // Which program this is, so a test can tell one start of it from another.
  say(`INF stand-in ${process.pid}`);
  say(`INF Requesting new quick Tunnel on https://api.trycloudflare.com for ${process.argv.slice(2).join(" ")}`);
  say("INF +--------------------------------------------------------------------------------------------+");
  say("INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |");
  say("INF |  https://stand-in-tunnel-for-tests.trycloudflare.com                                       |");
  say("INF +--------------------------------------------------------------------------------------------+");
}

setInterval(() => {}, 60_000);
process.on("SIGTERM", () => process.exit(0));
