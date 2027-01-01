// Pictures of people: the face beside what someone says.
//
// The server tells the browser to keep nothing a world holds, pictures
// included. So each picture is fetched once per visit and held here, and
// every place that shows it shares the one copy.

import { useEffect, useState } from "react";
import type { Person } from "../shared/types.ts";
import { api } from "./api.ts";

type Pictured = Pick<Person, "id" | "picture">;

/** Address of a picture to something the page can show, or null when it could not be had. */
const held = new Map<string, string | null>();
const asking = new Map<string, Promise<void>>();

function fetchPicture(address: string): Promise<void> {
  let job = asking.get(address);
  if (!job) {
    job = fetch(address)
      .then(async (res) => {
        held.set(address, res.ok ? URL.createObjectURL(await res.blob()) : null);
      })
      .catch(() => {
        // Not held, so the next screen that wants it asks again.
      })
      .finally(() => {
        asking.delete(address);
      });
    asking.set(address, job);
  }
  return job;
}

/**
 * Something an <img> can show for this person, or null: they have no
 * picture, or it has not arrived yet.
 */
export function usePicture(worldId: string, person: Pictured | undefined): string | null {
  return usePictureAt(person && person.picture ? api.pictureUrl(worldId, person) : "");
}

/** Something an <img> can show for the picture at an address, or null: there is no address, or it has not arrived yet. */
export function usePictureAt(address: string): string | null {
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!address || held.has(address)) return;
    let wanted = true;
    void fetchPicture(address).then(() => {
      if (wanted) redraw((n) => n + 1);
    });
    return () => {
      wanted = false;
    };
  }, [address]);
  return address ? (held.get(address) ?? null) : null;
}

/** The first letter of a name, for someone with no picture. */
export function initialOf(name: string): string {
  const first = [...name.trim()].find((ch) => /[\p{L}\p{N}]/u.test(ch));
  return first ? first.toLocaleUpperCase() : "?";
}

/**
 * A person's face: their picture, or a tile with their first letter. It says
 * nothing to a screen reader, because their name is always written beside it.
 */
export function Face({ worldId, person, name, src }: { worldId: string; person?: Pictured; name: string; /** A picture to show in place of the saved one. */ src?: string | null }) {
  const saved = usePicture(worldId, src === undefined ? person : undefined);
  const shown = src === undefined ? saved : src;
  // While a saved picture is on its way the tile is left empty, so a letter does not flash by.
  const waiting = src === undefined && !!person?.picture && !saved;
  return (
    <span className="face" aria-hidden="true" data-face={shown ? "picture" : "letter"}>
      {shown ? <img src={shown} alt="" draggable={false} /> : !waiting && <span className="face-letter">{initialOf(name)}</span>}
    </span>
  );
}

/** The longest side a kept picture has, in pixels: enough to fill the side of a person's page. */
const LONGEST_SIDE = 1024;

/** A picture that is still heavier than this is kept smaller. The server takes a little more, and no more than that. */
const HEAVIEST = 480 * 1024;

/**
 * Makes a chosen file small enough to keep: no more than 1024 pixels on its
 * longer side (half that for one that is still too heavy), saved again as a WebP or, where a browser cannot write those,
 * a JPEG. Whatever kind the file was, what is sent is one the server takes.
 */
/** A picture as a PNG, whatever it was kept as: the kind that can carry a character card. */
export async function asPng(from: string): Promise<Uint8Array> {
  const img = new Image();
  img.src = from;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  canvas.getContext("2d")?.drawImage(img, 0, 0);
  const made = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!made) throw new Error("Their picture could not be put in a file.");
  return new Uint8Array(await made.arrayBuffer());
}

export async function shrinkPicture(file: Blob): Promise<Blob> {
  const unreadable = new Error("That file could not be read as a picture.");
  const from = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = from;
    try {
      await img.decode();
    } catch {
      throw unreadable;
    }
    if (!img.naturalWidth || !img.naturalHeight) throw unreadable;
    const drawn = async (longest: number): Promise<Blob> => {
      const scale = Math.min(1, longest / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw unreadable;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const write = (type: string, quality: number): Promise<Blob | null> => new Promise((done) => canvas.toBlob(done, type, quality));
      const webp = await write("image/webp", 0.86);
      if (webp && webp.type === "image/webp") return webp;
      const jpeg = await write("image/jpeg", 0.88);
      if (jpeg) return jpeg;
      throw unreadable;
    };
    const full = await drawn(LONGEST_SIDE);
    return full.size <= HEAVIEST ? full : await drawn(LONGEST_SIDE / 2);
  } finally {
    URL.revokeObjectURL(from);
  }
}
