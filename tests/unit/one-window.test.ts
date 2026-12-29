// Cerberus as one window: the parts that can be tested without opening one.
// The window itself is tested in tests/app.

import { fork } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { onClose } from "../../src/desktop/closing.ts";
import { openLog } from "../../src/desktop/log.ts";
import { ACTIONS, actionOf, asUrl, failedPage, startingPage } from "../../src/desktop/pages.ts";
import { placesFor } from "../../src/desktop/places.ts";
import { ServiceFailure, Supervisor, type ServiceChild } from "../../src/desktop/supervisor.ts";
import { DEFAULT_SIZE, parseState, placeOn, SMALLEST } from "../../src/desktop/windowState.ts";
import { alreadyRunning, cerberusAnswers, clearRunning, instanceAt, readRunning, writeRunning } from "../../src/server/running.ts";
import { Services } from "../../src/server/services.ts";
import { StartError, startCerberus, type Running } from "../../src/server/start.ts";
import type { ServicesView } from "../../src/shared/services.ts";
import type { FromService, ToService } from "../../src/shared/shell.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cerberus-one-window-"));
  process.env.CERBERUS_HEADS = "off";
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("the list of what runs in the background", () => {
  it("asks each part where it stands, every time it is read", () => {
    const services = new Services();
    let state: "off" | "on" = "off";
    services.add({ id: "door", name: "The door", what: "Lets a phone in.", status: () => ({ state, detail: state === "on" ? "Open." : "" }) });
    expect(services.list()).toEqual([{ id: "door", name: "The door", what: "Lets a phone in.", state: "off", detail: "" }]);
    state = "on";
    expect(services.get("door")).toMatchObject({ state: "on", detail: "Open." });
    expect(services.get("nothing")).toBeUndefined();
  });

  it("keeps the order parts were added in, and a part added again replaces itself", () => {
    const services = new Services();
    const part = (id: string, detail: string) => ({ id, name: id, what: "", status: () => ({ state: "on" as const, detail }) });
    services.add(part("a", "first"));
    services.add(part("b", "second"));
    services.add(part("a", "again"));
    expect(services.list().map((s) => [s.id, s.detail])).toEqual([
      ["a", "again"],
      ["b", "second"],
    ]);
  });

  it("shows a part that cannot answer as not working, and still lists the others", () => {
    const services = new Services();
    services.add({
      id: "broken",
      name: "Broken",
      what: "",
      status: () => {
        throw new Error("no idea");
      },
    });
    services.add({ id: "fine", name: "Fine", what: "", status: () => ({ state: "on", detail: "" }) });
    const [broken, fine] = services.list();
    expect(broken).toMatchObject({ state: "failed" });
    expect(broken!.detail).toContain("no idea");
    expect(fine).toMatchObject({ state: "on" });
  });
});

describe("the note a running Cerberus leaves in its data folder", () => {
  const mine = { instance: "abc123", port: 42070, pid: 77, since: "2026-12-25T00:00:00.000Z" };

  it("is read back as it was written", () => {
    writeRunning(dir, mine);
    expect(readRunning(dir)).toEqual(mine);
  });

  it("counts as no note when it is missing or makes no sense", () => {
    expect(readRunning(dir)).toBeNull();
    for (const text of ["", "not json", "{}", '{"instance":"","port":42070}', '{"instance":"x","port":"42070"}', '{"instance":"x","port":0}', '{"instance":"x","port":70000}']) {
      writeFileSync(join(dir, "running.json"), text);
      expect(readRunning(dir), text).toBeNull();
    }
  });

  it("is only taken away by the Cerberus that wrote it", () => {
    writeRunning(dir, mine);
    clearRunning(dir, "someone-else");
    expect(readRunning(dir)).toEqual(mine);
    clearRunning(dir, mine.instance);
    expect(readRunning(dir)).toBeNull();
  });

  it("is ignored when nothing answers on its port any more", async () => {
    // A port that was free a moment ago, with nothing listening on it now.
    const port = await freePort();
    writeRunning(dir, { ...mine, port });
    expect(await alreadyRunning(dir, 300)).toBe(0);
    expect(await cerberusAnswers(port, 300)).toBe(false);
    expect(await instanceAt(port, 300)).toBe("");
  });
});

function freePort(): Promise<number> {
  return new Promise((done) => {
    const probe = createServer();
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => done(port));
    });
  });
}

function hold(port: number): Promise<Server> {
  return new Promise((done) => {
    const server = createServer();
    server.listen(port, "127.0.0.1", () => done(server));
  });
}

describe("starting and stopping Cerberus", () => {
  const started: Running[] = [];
  const begin = async (options: Parameters<typeof startCerberus>[0] = {}): Promise<Running> => {
    const running = await startCerberus({ port: 0, outsidePort: 0, dataDir: dir, ...options });
    started.push(running);
    return running;
  };
  afterEach(async () => {
    for (const running of started.splice(0)) await running.stop();
  });

  const view = async (port: number): Promise<ServicesView> => (await (await fetch(`http://127.0.0.1:${port}/api/services`)).json()) as ServicesView;

  it("answers on a port, lists its hidden parts, and leaves its note", async () => {
    const running = await begin();
    expect(running.port).toBeGreaterThan(0);
    expect(running.outsideOn).toBe(false);
    expect(await cerberusAnswers(running.port)).toBe(true);

    const v = await view(running.port);
    expect(v.shell).toBe("console");
    expect(v.instance).toBe(running.instance);
    expect(v.window).toEqual({ stayForDevices: true });
    expect(v.services.map((s) => [s.id, s.state])).toEqual([
      ["server", "on"],
      ["outside-door", "off"],
      ["tunnel", "off"],
      ["meaning", "off"],
    ]);
    expect(v.services[0]!.detail).toContain(`http://localhost:${running.port}`);

    expect(readRunning(dir)).toMatchObject({ instance: running.instance, port: running.port, pid: process.pid });
    expect(await alreadyRunning(dir)).toBe(running.port);
  });

  it("says it is the app window when it is started as one", async () => {
    const running = await begin({ shell: "window" });
    expect((await view(running.port)).shell).toBe("window");
  });

  it("remembers what closing the window should do", async () => {
    const running = await begin();
    const put = (body: unknown): Promise<Response> =>
      fetch(`http://127.0.0.1:${running.port}/api/window`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    expect((await put({ stayForDevices: "no" })).status).toBe(400);
    const saved = (await (await put({ stayForDevices: false })).json()) as ServicesView;
    expect(saved.window).toEqual({ stayForDevices: false });
    expect((await view(running.port)).window).toEqual({ stayForDevices: false });
  });

  it("will not start a second Cerberus on the same worlds, and says where the first one is", async () => {
    const first = await begin();
    const second = startCerberus({ port: 0, outsidePort: 0, dataDir: dir });
    await expect(second).rejects.toBeInstanceOf(StartError);
    await expect(second).rejects.toMatchObject({ code: "running", port: first.port });
    await expect(second).rejects.toThrow(`http://localhost:${first.port}`);
    // The first one was not disturbed.
    expect(await instanceAt(first.port)).toBe(first.instance);
  });

  it("stops answering and takes its note away, after which it can be started again", async () => {
    const first = await startCerberus({ port: 0, outsidePort: 0, dataDir: dir });
    await first.stop();
    expect(await cerberusAnswers(first.port, 300)).toBe(false);
    expect(existsSync(join(dir, "running.json"))).toBe(false);
    // Stopping twice is the same as stopping once.
    await first.stop();

    const again = await begin();
    expect(again.instance).not.toBe(first.instance);
    expect(await cerberusAnswers(again.port)).toBe(true);
  });

  it("starts over a note that a crash left behind", async () => {
    writeRunning(dir, { instance: "died-without-a-word", port: await freePort(), pid: 1, since: "" });
    const running = await begin();
    expect(readRunning(dir)?.instance).toBe(running.instance);
  });

  it("gives up with a plain sentence when its port is taken", async () => {
    const port = await freePort();
    const other = await hold(port);
    try {
      const attempt = startCerberus({ port, outsidePort: 0, dataDir: dir });
      await expect(attempt).rejects.toMatchObject({ code: "port", port });
      await expect(attempt).rejects.toThrow(`Port ${port} is already in use`);
      // Nothing was left open or behind: the same folder starts cleanly afterwards.
      expect(existsSync(join(dir, "running.json"))).toBe(false);
    } finally {
      other.close();
    }
  });

  it("takes any free port instead when told it may, as the app window does", async () => {
    const port = await freePort();
    const other = await hold(port);
    try {
      const running = await begin({ port, anyPort: true });
      expect(running.port).not.toBe(port);
      expect(await cerberusAnswers(running.port)).toBe(true);
    } finally {
      other.close();
    }
  });
});

// ---- the hidden story server, as the window runs it ------------------------------

const servicePath = fileURLToPath(new URL("../../src/server/service.ts", import.meta.url));

/** The real story server in a process of its own, as plain Node runs it. */
function forkReal(env: Record<string, string>): () => ServiceChild & { pid: number } {
  return () => {
    const child = fork(servicePath, [], { env: { ...process.env, CERBERUS_OUTSIDE_PORT: "0", ...env }, stdio: "ignore" });
    return {
      pid: child.pid ?? 0,
      send: (message: ToService) => void child.send(message),
      kill: () => void child.kill("SIGKILL"),
      onMessage: (listener) => void child.on("message", (m) => listener(m as FromService)),
      onExit: (listener) => void child.on("exit", (code) => listener(code)),
    };
  };
}

/** A pretend hidden process that does what the test tells it to. */
class FakeChild implements ServiceChild {
  sent: ToService[] = [];
  killed = false;
  private messages: ((m: FromService) => void)[] = [];
  private exits: ((code: number | null) => void)[] = [];
  /** When true it leaves as soon as it is asked to stop, as the real one does. */
  polite = true;

  send(message: ToService): void {
    this.sent.push(message);
    if (this.polite) queueMicrotask(() => this.exit(0));
  }
  kill(): void {
    this.killed = true;
    queueMicrotask(() => this.exit(null));
  }
  onMessage(listener: (m: FromService) => void): void {
    this.messages.push(listener);
  }
  onExit(listener: (code: number | null) => void): void {
    this.exits.push(listener);
  }
  say(message: FromService): void {
    for (const listener of this.messages) listener(message);
  }
  private gone = false;
  exit(code: number | null): void {
    if (this.gone) return;
    this.gone = true;
    for (const listener of this.exits) listener(code);
  }
}

const READY: FromService = { type: "ready", port: 5000, instance: "one", dataDir: "/data" };
const tick = (): Promise<void> => new Promise((done) => setTimeout(done, 5));

describe("keeping the hidden story server running", () => {
  it("is ready when the server says so", async () => {
    const child = new FakeChild();
    const supervisor = new Supervisor({ fork: () => child });
    const start = supervisor.start();
    child.say(READY);
    expect(await start).toEqual({ port: 5000, instance: "one", dataDir: "/data" });
    expect(supervisor.running).toBe(true);
  });

  it("passes on the server's own reason when it cannot start", async () => {
    const child = new FakeChild();
    const supervisor = new Supervisor({ fork: () => child });
    const start = supervisor.start();
    child.say({ type: "failed", code: "running", port: 42090, message: "Cerberus is already running with these worlds." });
    child.exit(3);
    await expect(start).rejects.toBeInstanceOf(ServiceFailure);
    await expect(start).rejects.toMatchObject({ code: "running", port: 42090, message: "Cerberus is already running with these worlds." });
    expect(supervisor.running).toBe(false);
  });

  it("says so when the server ends without a word, or never gets ready", async () => {
    const silent = new FakeChild();
    const first = new Supervisor({ fork: () => silent }).start();
    silent.exit(1);
    await expect(first).rejects.toMatchObject({ code: "exit" });

    const slow = new FakeChild();
    const second = new Supervisor({ fork: () => slow, readyMs: 10 }).start();
    await expect(second).rejects.toMatchObject({ code: "timeout" });
    expect(slow.killed).toBe(true);
  });

  it("starts the server again when it dies by itself, and says where it is now", async () => {
    const children: FakeChild[] = [];
    const events: string[] = [];
    const supervisor = new Supervisor({
      fork: () => {
        const child = new FakeChild();
        children.push(child);
        return child;
      },
      onDown: () => events.push("down"),
      onBack: (ready) => events.push(`back on ${ready.port}`),
      onGone: (failure) => events.push(`gone: ${failure.code}`),
    });
    const start = supervisor.start();
    children[0]!.say(READY);
    await start;

    children[0]!.exit(1);
    await tick();
    expect(children).toHaveLength(2);
    children[1]!.say({ ...READY, port: 5001 });
    await tick();
    expect(events).toEqual(["down", "back on 5001"]);
  });

  it("gives up after dying too often in a short while", async () => {
    const children: FakeChild[] = [];
    const events: string[] = [];
    const supervisor = new Supervisor({
      fork: () => {
        const child = new FakeChild();
        children.push(child);
        return child;
      },
      restarts: 2,
      onDown: () => events.push("down"),
      onBack: () => events.push("back"),
      onGone: (failure) => events.push(`gone: ${failure.message}`),
    });
    const start = supervisor.start();
    children[0]!.say(READY);
    await start;

    for (const n of [0, 1, 2]) {
      children[n]!.exit(1);
      await tick();
      children[n + 1]?.say(READY);
      await tick();
    }
    expect(children).toHaveLength(3);
    expect(events.slice(0, 4)).toEqual(["down", "back", "down", "back"]);
    expect(events[4]).toMatch(/^gone: The story server keeps stopping by itself/);
  });

  it("asks the server to stop and waits for it, and does not start it again afterwards", async () => {
    const children: FakeChild[] = [];
    const supervisor = new Supervisor({
      fork: () => {
        const child = new FakeChild();
        children.push(child);
        return child;
      },
    });
    const start = supervisor.start();
    children[0]!.say(READY);
    await start;

    await supervisor.stop();
    expect(children[0]!.sent).toEqual([{ type: "stop" }]);
    expect(children[0]!.killed).toBe(false);
    await tick();
    expect(children).toHaveLength(1);
    expect(supervisor.running).toBe(false);
    // Nothing to stop is not an error.
    await supervisor.stop();
  });

  it("ends a server that does not stop in time", async () => {
    const child = new FakeChild();
    child.polite = false;
    const supervisor = new Supervisor({ fork: () => child, stopMs: 20 });
    const start = supervisor.start();
    child.say(READY);
    await start;
    await supervisor.stop();
    expect(child.killed).toBe(true);
  });

  it("runs the real story server: ready, answering, and stopped cleanly", async () => {
    const supervisor = new Supervisor({ fork: forkReal({ CERBERUS_DATA: dir, CERBERUS_PORT: "0" }), readyMs: 20_000 });
    const ready = await supervisor.start();
    expect(ready.dataDir).toBe(dir);
    expect(await instanceAt(ready.port)).toBe(ready.instance);
    const view = (await (await fetch(`http://127.0.0.1:${ready.port}/api/services`)).json()) as ServicesView;
    expect(view.shell).toBe("window");

    await supervisor.stop();
    expect(await cerberusAnswers(ready.port, 300)).toBe(false);
    expect(readRunning(dir)).toBeNull();
  }, 30_000);

  it("is told by the real story server that these worlds are already in use", async () => {
    const first = new Supervisor({ fork: forkReal({ CERBERUS_DATA: dir, CERBERUS_PORT: "0" }), readyMs: 20_000 });
    const ready = await first.start();
    try {
      const second = new Supervisor({ fork: forkReal({ CERBERUS_DATA: dir, CERBERUS_PORT: "0" }), readyMs: 20_000 });
      await expect(second.start()).rejects.toMatchObject({ code: "running", port: ready.port });
    } finally {
      await first.stop();
    }
  }, 30_000);

  it("the real story server stops when whatever started it goes away", async () => {
    let disconnect = (): void => {};
    const supervisor = new Supervisor({
      // Started by hand here, to keep hold of the link between the two.
      fork: () => {
        const child = fork(servicePath, [], { env: { ...process.env, CERBERUS_OUTSIDE_PORT: "0", CERBERUS_DATA: dir, CERBERUS_PORT: "0" }, stdio: "ignore" });
        disconnect = () => child.disconnect();
        return {
          send: (message: ToService) => void child.send(message),
          kill: () => void child.kill("SIGKILL"),
          onMessage: (listener) => void child.on("message", (m) => listener(m as FromService)),
          onExit: (listener) => void child.on("exit", (code) => listener(code)),
        };
      },
      readyMs: 20_000,
      restarts: 0,
    });
    const ready = await supervisor.start();
    disconnect();
    // It closes its worlds and takes its note away as the last thing it does.
    const end = Date.now() + 8000;
    while (Date.now() < end && readRunning(dir) !== null) await tick();
    expect(readRunning(dir)).toBeNull();
    expect(await cerberusAnswers(ready.port, 200)).toBe(false);
  }, 30_000);
});

describe("what closing the window does", () => {
  const usual = { owned: true, stayForDevices: true, outsideOn: true, hasTray: true };

  it("stays by the clock only while other devices can play", () => {
    expect(onClose(usual)).toBe("hide");
    expect(onClose({ ...usual, outsideOn: false })).toBe("quit");
  });

  it("stops when the player chose that, whatever else is on", () => {
    expect(onClose({ ...usual, stayForDevices: false })).toBe("quit");
  });

  it("never hides where it could not be found again", () => {
    expect(onClose({ ...usual, hasTray: false })).toBe("quit");
  });

  it("only closes the window when the Cerberus it shows was started by something else", () => {
    expect(onClose({ ...usual, owned: false })).toBe("quit");
  });
});

describe("where the window opens", () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1040 };

  it("opens at its usual size the first time, with no place of its own", () => {
    expect(placeOn(parseState(null), [screen])).toEqual(DEFAULT_SIZE);
    expect(placeOn(parseState("nonsense"), [screen])).toEqual(DEFAULT_SIZE);
  });

  it("comes back where it was left", () => {
    const saved = JSON.stringify({ box: { x: 300, y: 120, width: 1000, height: 700 }, maximized: true });
    const state = parseState(saved);
    expect(state.maximized).toBe(true);
    expect(placeOn(state, [screen])).toEqual({ x: 300, y: 120, width: 1000, height: 700 });
  });

  it("drops a place on a screen that is no longer plugged in", () => {
    const onSecondScreen = parseState(JSON.stringify({ box: { x: 2400, y: 100, width: 1000, height: 700 } }));
    expect(placeOn(onSecondScreen, [screen])).toEqual(DEFAULT_SIZE);
    expect(placeOn(onSecondScreen, [screen, { x: 1920, y: 0, width: 1920, height: 1040 }])).toMatchObject({ x: 2400, y: 100 });
  });

  it("is never bigger than the screen or smaller than can be read", () => {
    expect(placeOn(parseState(null), [{ x: 0, y: 0, width: 1024, height: 700 }])).toEqual({ width: 1024, height: 700 });
    const tiny = parseState(JSON.stringify({ box: { x: 10, y: 10, width: 50, height: 40 } }));
    expect(placeOn(tiny, [screen])).toMatchObject(SMALLEST);
  });

  it("takes no numbers that are not numbers", () => {
    expect(parseState(JSON.stringify({ box: { x: "1", y: 2, width: 3, height: 4 } })).box).toBeNull();
    expect(parseState(JSON.stringify({ box: { x: 1, y: 2, width: null, height: 4 } })).box).toBeNull();
  });
});

describe("where the app keeps things", () => {
  it("uses the copy's own data folder when run from a copy of the code", () => {
    const places = placesFor({ root: "/code/cerberus", packaged: false, appData: "/home/me/.config", env: {} });
    expect(places.dataDir).toBe(join("/code/cerberus", "data"));
    expect(places.profile).toBe(join("/code/cerberus", "data", "window"));
    expect(places.logFile).toBe(join("/code/cerberus", "data", "logs", "cerberus.log"));
  });

  it("uses the user's app data folder when installed, never the program's own folder", () => {
    const places = placesFor({ root: "/opt/Cerberus/resources/app", packaged: true, appData: "/home/me/.config", env: {} });
    expect(places.dataDir).toBe(join("/home/me/.config", "Cerberus"));
    expect(places.dataDir.startsWith("/opt")).toBe(false);
  });

  it("goes where it is told, installed or not", () => {
    for (const packaged of [true, false]) {
      const places = placesFor({ root: "/code", packaged, appData: "/appdata", env: { CERBERUS_DATA: dir } });
      expect(places.dataDir).toBe(dir);
      expect(places.profile).toBe(join(dir, "window"));
    }
  });
});

describe("the window's own two pages", () => {
  it("knows its own links from every other address", () => {
    expect(actionOf(`${ACTIONS}again`)).toBe("again");
    expect(actionOf(`${ACTIONS}quit`)).toBe("quit");
    expect(actionOf(`${ACTIONS}log?x=1`)).toBe("log");
    expect(actionOf(`${ACTIONS}delete-everything`)).toBeNull();
    expect(actionOf("https://example.com/again")).toBeNull();
    expect(actionOf("http://127.0.0.1:42070/")).toBeNull();
  });

  it("shows what went wrong as words, never as a page of its own making", () => {
    const html = failedPage({ message: 'Port 42070 is <in use> & "busy"', lines: ["<script>alert(1)</script>", "second line"], logFile: "C:\\data\\logs\\cerberus.log" });
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("<in use>");
    expect(html).toContain("&#60;script&#62;alert(1)&#60;/script&#62;");
    expect(html).toContain("Try again");
    expect(html).toContain("Quit");
    // No script of its own either.
    expect(html).not.toMatch(/<script/i);
    expect(asUrl(html).startsWith("data:text/html;charset=utf-8,")).toBe(true);
  });

  it("offers a way out of a version that does not start, only where there is one", () => {
    const input = { message: "No.", lines: [], logFile: "log" };
    const both = failedPage({ ...input, ways: { newest: true, main: "Main <version>", alone: 60 } });
    expect(both).toContain(`href="${ACTIONS}newest"`);
    expect(both).toContain(`href="${ACTIONS}main"`);
    expect(both).toContain("Main &#60;version&#62;");
    expect(both).toContain("by itself in 60 seconds");
    expect(actionOf(`${ACTIONS}main`)).toBe("main");
    const none = failedPage(input);
    expect(none).not.toContain(`${ACTIONS}newest`);
    expect(none).not.toContain(`${ACTIONS}main`);
    expect(none).not.toContain("by itself");
  });

  it("says what it is doing while it starts", () => {
    expect(startingPage()).toContain("Starting");
    expect(startingPage("Starting again")).toContain("Starting again");
  });
});

describe("the log the hidden parts write to", () => {
  it("keeps whole lines, with the time, and hands back the newest", () => {
    const file = join(dir, "logs", "cerberus.log");
    const log = openLog(file);
    log.write("first li");
    log.write("ne\nsecond line\r\n\nthi");
    log.write(Buffer.from("rd line\n"));
    log.say("the window's own line");
    expect(log.tail(2)).toEqual(["third line", "the window's own line"]);
    const written = readFileSync(file, "utf8").trim().split("\n");
    expect(written).toHaveLength(4);
    expect(written[0]).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z first line$/);
  });

  it("sets a full file aside and begins a new one", () => {
    const file = join(dir, "cerberus.log");
    writeFileSync(file, "x".repeat(1024 * 1024 + 1));
    const log = openLog(file);
    log.say("fresh");
    expect(readFileSync(file, "utf8")).toMatch(/fresh\n$/);
    expect(readFileSync(file, "utf8").length).toBeLessThan(200);
    expect(existsSync(`${file}.old`)).toBe(true);
  });

  it("never stops the app when it cannot be written", () => {
    // A folder where the file should be.
    const file = join(dir, "taken");
    mkdirSync(file);
    const log = openLog(file);
    expect(() => log.say("still fine")).not.toThrow();
    expect(log.tail(1)).toEqual(["still fine"]);
  });
});
