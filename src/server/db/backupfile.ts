// A backup as it leaves Cerberus, and the way back.
//
// A world is a database file, and anything that opens databases, or searches
// text, can read all of it. So a backup is not handed out as that file. Its
// bytes are scrambled first, behind sixteen letters that say what it is, and
// Cerberus puts them back when it is restored.
//
// This is not a lock, and must not be taken for one. Anyone can work out the
// key: it is made from the line below, so that every Cerberus on any PC opens
// every backup, and nobody can lose a story by losing a password. It keeps a
// file that was downloaded or passed on from being read by accident.
//
// Losing a story would be far worse than leaving it readable. Hence a plain
// cipher that changes each byte by itself, with nothing packed or signed: a
// byte that is damaged on the way damages that one byte of the world and no
// other, exactly as it would have in the plain file. And backups made before
// this, which are the plain file, are restored as they always were.
//
// Should Cerberus itself ever be out of reach, this gives the plain file back:
//   tail -c +17 the-backup.cerberus | openssl enc -d -aes-256-ctr -iv 0 \
//     -K 8260acafe543d66ad7f595f41b869d6b1e8b761582de50bbe1f038aabefea2ce > world.db

import { createCipheriv, createDecipheriv, createHash } from "node:crypto";

/** The first sixteen letters of a backup. The last one goes up if the way it is made ever changes. */
const MARK = "Cerberus world 1";
const FAMILY = MARK.slice(0, -1);

// These two may never change: every backup made with MARK needs them.
const KEY = createHash("sha256").update(MARK).digest();
const START = Buffer.alloc(16);

/** What a file handed in as a backup turns out to be. */
export type BackupKind = "wrapped" | "newer" | "other";

export function backupKind(bytes: Uint8Array): BackupKind {
  const first = Buffer.from(bytes.subarray(0, MARK.length)).toString("latin1");
  if (first === MARK) return "wrapped";
  return first.length === MARK.length && first.startsWith(FAMILY) ? "newer" : "other";
}

/** A world's file, made ready to be handed out. */
export function wrapBackup(world: Uint8Array): Uint8Array {
  const cipher = createCipheriv("aes-256-ctr", KEY, START);
  return Buffer.concat([Buffer.from(MARK, "latin1"), cipher.update(world), cipher.final()]);
}

/** The world's file again. Anything that was never wrapped comes back as it is. */
export function unwrapBackup(bytes: Uint8Array): Uint8Array {
  if (backupKind(bytes) !== "wrapped") return bytes;
  const decipher = createDecipheriv("aes-256-ctr", KEY, START);
  return Buffer.concat([decipher.update(bytes.subarray(MARK.length)), decipher.final()]);
}
