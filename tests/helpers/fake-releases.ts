// A pretend releases page for tests. It answers the question "which release
// of Cloudflare's tunnel program is the newest" the way GitHub does, and hands
// out the one file, so that no test ever asks GitHub or fetches the real
// program.

import { createHash } from "node:crypto";
import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface Behaviour {
  version: string;
  /** The file's name on the releases page. */
  file: string;
  /** The program as it was published: its SHA-256 is what the release says. */
  program: Buffer;
  /** Where the SHA-256 is published: beside the file, in the release's notes, in both, or nowhere. */
  checksum: "beside" | "notes" | "both" | "none";
  /** What is really sent, when that is not the program as published. */
  sends?: Buffer;
  /** Answer the question about the newest release with this status instead. */
  refuse?: number;
  /** All of the file; half and then the line drops; half and then nothing more; or a piece at a time. */
  how: "whole" | "cut" | "silent" | "slow";
  /** With "slow": how many pieces, and how long between them. */
  pieces?: number;
  pauseMs?: number;
}

export interface FakeReleases {
  /** The page's own address, which every file's address begins with. */
  url: string;
  /** Where the newest release is asked for. */
  latest: string;
  /** Every question it was asked, in order. */
  asked: { path: string; headers: IncomingHttpHeaders }[];
  /** How it behaves. Change it between questions. */
  now: Behaviour;
  close(): Promise<void>;
}

export const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

/** The release, as GitHub's API words it. Only the parts Cerberus reads, and a few it must pass over. */
export function releaseAnswer(url: string, b: Behaviour): Record<string, unknown> {
  const sum = sha256(b.program);
  const beside = b.checksum === "beside" || b.checksum === "both";
  const inNotes = b.checksum === "notes" || b.checksum === "both";
  const other = "0".repeat(64);
  return {
    tag_name: b.version,
    name: b.version,
    draft: false,
    prerelease: false,
    body: ["### Bug Fixes", "- A made-up line.", "", "### SHA256 Checksums:", "```", `some-other-file.deb: ${other}`, ...(inNotes ? [`${b.file}: ${sum}`] : []), "```"].join("\n"),
    assets: [
      { name: "some-other-file.deb", size: 12, browser_download_url: `${url}/cloudflare/cloudflared/releases/download/${b.version}/some-other-file.deb`, digest: `sha256:${other}` },
      {
        name: b.file,
        size: b.program.length,
        browser_download_url: `${url}/cloudflare/cloudflared/releases/download/${b.version}/${b.file}`,
        ...(beside ? { digest: `sha256:${sum}` } : {}),
      },
    ],
  };
}

function send(res: ServerResponse, b: Behaviour): void {
  const bytes = b.sends ?? b.program;
  res.writeHead(200, { "content-type": "application/octet-stream", "content-length": String(bytes.length) });
  if (b.how === "whole") {
    res.end(bytes);
    return;
  }
  if (b.how === "cut" || b.how === "silent") {
    res.write(bytes.subarray(0, Math.floor(bytes.length / 2)));
    if (b.how === "cut") setTimeout(() => res.destroy(), 30);
    return;
  }
  const pieces = Math.max(2, b.pieces ?? 6);
  const size = Math.ceil(bytes.length / pieces);
  let at = 0;
  const next = (): void => {
    if (res.destroyed) return;
    const piece = bytes.subarray(at, at + size);
    at += size;
    if (at >= bytes.length) res.end(piece);
    else {
      res.write(piece);
      setTimeout(next, b.pauseMs ?? 40);
    }
  };
  next();
}

export async function fakeReleases(start: Partial<Behaviour> & { file: string; program: Buffer }): Promise<FakeReleases> {
  const asked: FakeReleases["asked"] = [];
  const page = { now: { version: "2026.12.2", checksum: "both", how: "whole", ...start } as Behaviour };
  let url = "";
  const server: Server = createServer((req, res) => {
    const path = req.url ?? "";
    asked.push({ path, headers: req.headers });
    const b = page.now;
    if (path === "/repos/cloudflare/cloudflared/releases/latest") {
      if (b.refuse) {
        res.writeHead(b.refuse, { "content-type": "application/json" });
        res.end(JSON.stringify({ message: "API rate limit exceeded" }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(releaseAnswer(url, b)));
      return;
    }
    // GitHub sends whoever asks for a file on to where the file really is.
    if (path === `/cloudflare/cloudflared/releases/download/${b.version}/${b.file}`) {
      res.writeHead(302, { location: `${url}/kept-elsewhere/${b.file}` });
      res.end();
      return;
    }
    if (path === `/kept-elsewhere/${b.file}`) {
      send(res, b);
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not Found");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url,
    latest: `${url}/repos/cloudflare/cloudflared/releases/latest`,
    asked,
    get now() {
      return page.now;
    },
    set now(b: Behaviour) {
      page.now = b;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/**
 * A program that behaves as the tunnel program does in tests: the stand-in
 * script with a first line that says what runs it. It only runs where a file
 * can say that, which Windows cannot.
 */
export function standinProgram(script: string): Buffer {
  return Buffer.from(`#!${process.execPath}\n${script}`, "utf8");
}
