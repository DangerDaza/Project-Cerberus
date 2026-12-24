// The password that lets another device in.
//
// It is never saved. What is saved is the result of running it through
// scrypt, a function that is slow and memory-hungry on purpose, so that
// someone who got hold of the settings file would still have to guess, and
// each guess would cost them real work.

import { randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";

/** The shortest password taken. It is the only lock on the door, so it is long. */
export const PASSWORD_MIN = 15;
/** The longest password taken, so that a huge one can't be used to keep the PC busy. */
export const PASSWORD_MAX = 128;

/** How hard scrypt works. Saved beside each password, so it can be raised later. */
export interface ScryptCost {
  n: number;
  r: number;
  p: number;
}

/** About 128 MB of memory for each check. */
export const SCRYPT_COST: ScryptCost = { n: 2 ** 17, r: 8, p: 1 };

export interface StoredPassword extends ScryptCost {
  salt: string;
  hash: string;
}

const KEY_BYTES = 64;

function derive(password: string, salt: Buffer, cost: ScryptCost): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize("NFKC"),
      salt,
      KEY_BYTES,
      // scrypt needs about 128 * N * r bytes; Node refuses unless told it may use that much.
      { N: cost.n, r: cost.r, p: cost.p, maxmem: 128 * cost.n * cost.r * 2 },
      (err, key) => (err ? reject(err) : resolve(key)),
    );
  });
}

export async function hashPassword(password: string, cost: ScryptCost = SCRYPT_COST): Promise<StoredPassword> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, cost);
  return { ...cost, salt: salt.toString("base64"), hash: key.toString("base64") };
}

export async function verifyPassword(password: string, stored: StoredPassword): Promise<boolean> {
  const want = Buffer.from(stored.hash, "base64");
  const got = await derive(password, Buffer.from(stored.salt, "base64"), stored);
  // Compared in a way that takes the same time whether the first or the last byte differs.
  return want.length === got.length && timingSafeEqual(want, got);
}

/** A few long passwords that are still the first thing anyone would try. */
const TOO_COMMON = [
  "passwordpassword",
  "password12345678",
  "qwertyuiopasdfgh",
  "qwertyuiopasdfghjkl",
  "letmeinletmeinletmein",
  "iloveyouiloveyou",
  "adminadminadminadmin",
  "cerberuscerberus",
];

/** True when the text is one short piece said over and over, like "abcabcabc". */
function repeats(text: string): boolean {
  for (let size = 1; size <= 4; size++) {
    const piece = text.slice(0, size);
    if (piece.repeat(Math.ceil(text.length / size)).slice(0, text.length) === text) return true;
  }
  return false;
}

/**
 * True when every character is one step on from the one before, up or down,
 * like "123456" or "fedcba", also when it starts over ("…890123…", "…xyzabc…").
 */
function counts(text: string): boolean {
  const codes = [...text].map((ch) => ch.codePointAt(0) ?? 0);
  const steps = codes.slice(1).map((code, i) => code - (codes[i] ?? 0));
  // Going up: one on, or back from 9 to 0, or from z to a. Going down is the mirror of that.
  const runs = (step: number): boolean => steps.every((s) => s === step || s === -9 * step || s === -25 * step);
  return runs(1) || runs(-1);
}

/** What is wrong with a password, in a sentence, or null when it will do. */
export function checkPassword(password: string): string | null {
  const length = [...password].length;
  if (length < PASSWORD_MIN) {
    return `The password needs at least ${PASSWORD_MIN} characters. Several words in a row are easy to type and hard to guess.`;
  }
  if (length > PASSWORD_MAX) return `The password can be at most ${PASSWORD_MAX} characters long.`;
  const plain = password.toLowerCase().replace(/[\s\-_.]/g, "");
  if (repeats(plain) || counts(plain) || TOO_COMMON.some((c) => plain === c || plain.startsWith(c))) {
    return "That password is one of the first anyone would try. Pick something less obvious, or let Cerberus make one.";
  }
  return null;
}

const CONSONANTS = "bdfghjkmnprstvwz";
const VOWELS = "aeiou";

/**
 * A password made by chance: five made-up words such as "duvi-seko-ramo-tibe-walu".
 * Each word is one of 6,400, so there are about ten billion billion in all.
 */
export function suggestPassword(): string {
  const words: string[] = [];
  for (let w = 0; w < 5; w++) {
    let word = "";
    for (let s = 0; s < 2; s++) {
      word += CONSONANTS[randomInt(CONSONANTS.length)] ?? "";
      word += VOWELS[randomInt(VOWELS.length)] ?? "";
    }
    words.push(word);
  }
  return words.join("-");
}
