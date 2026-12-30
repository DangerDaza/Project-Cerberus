// What Settings shows of the backups Cerberus makes by itself, and of the lock on the saved keys.

export interface WorldBackups {
  id: string;
  name: string;
  /** False for a world that is deleted or gone. Its copies can still be brought back. */
  here: boolean;
  /** Newest first. */
  copies: { file: string; at: string; bytes: number }[];
  /** Why the last try failed. Empty when it did not. */
  problem: string;
}

export interface BackupsInfo {
  worlds: WorldBackups[];
  /** Where they lie on the PC. */
  folder: string;
  /** The second place, or an empty folder when none is chosen. */
  second: { folder: string; problem: string };
  /** Folders on the PC that are not on the disk the worlds are on. */
  suggestions: string[];
  /** Worlds left out just now because something was being written in them. */
  busy: number;
}

export interface KeyLockInfo {
  /** Whether this kind of PC can lock keys at all. */
  possible: boolean;
  keys: number;
  /** How many of those are saved as they were typed. */
  open: number;
  /** Names of the connections and voice services whose key cannot be read here. */
  stuck: string[];
  /** True when it will never open here, so the keys have to be typed again. */
  refused: boolean;
  problem: string;
  /** Older files that still hold a key as it was typed. */
  older: number;
}
