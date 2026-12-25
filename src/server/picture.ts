// A person's picture: which kinds of file are taken, and how each is told
// from the way it begins. What a file says it is counts for nothing; a world
// file can come from someone else, so the bytes are looked at when a picture
// is saved and again whenever one is sent out.

/** The screen makes a picture small before sending it, so a real one is far under this. */
export const PICTURE_MAX_BYTES = 512 * 1024;

export type PictureKind = "image/webp" | "image/jpeg" | "image/png";

/** The kind of picture these bytes are, or null when they are none of the kinds taken. */
export function pictureKind(bytes: Uint8Array): PictureKind | null {
  // A file made elsewhere can hold anything in that column.
  if (!(bytes instanceof Uint8Array)) return null;
  const has = (at: number, ...want: number[]): boolean => want.every((b, i) => bytes[at + i] === b);
  if (bytes.length >= 12 && has(0, 0x52, 0x49, 0x46, 0x46) && has(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (bytes.length >= 3 && has(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (bytes.length >= 8 && has(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  return null;
}
