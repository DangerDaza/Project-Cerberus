// Playing from another device: what the screen is told about the door.

/**
 * Which door a screen came in by. "local" is the PC Cerberus runs on.
 * "outside" is every other device, and each one has to sign in first.
 */
export type DoorKind = "local" | "outside";

/** What any screen may ask before it has signed in. */
export interface DoorInfo {
  door: DoorKind;
  /** Always true at the PC itself. */
  signedIn: boolean;
  /** Seconds until another try at the password is allowed. 0 when one is allowed now. */
  waitSeconds: number;
  /** True when the door has shut after too many wrong guesses. Only the PC can open it again. */
  shut: boolean;
}

export type LoginResult =
  | { ok: true }
  | {
      ok: false;
      reason: "wrong" | "wait" | "shut" | "off" | "busy";
      /** Seconds until another try is allowed. */
      waitSeconds: number;
      /** Wrong guesses still allowed before the next wait. */
      triesLeft: number;
      /** The same, in a sentence to show. */
      message: string;
    };

/** A device that is signed in. */
export interface RemoteDevice {
  id: string;
  /** What kind of device it said it was, such as "iPhone". Never its own words. */
  device: string;
  since: string;
  seen: string;
}

export type RemoteEventKind =
  | "signed_in"
  | "signed_out"
  | "wrong"
  | "locked"
  | "shut"
  | "reopened"
  | "password"
  | "on"
  | "off";

/** Something that happened at the door, for the PC to show. */
export interface RemoteEvent {
  at: string;
  kind: RemoteEventKind;
  device: string;
}

/**
 * off: not started. starting: asked for, no address yet. on: has an address.
 * missing: the cloudflared program is not on this PC. failed: it stopped or never got an address.
 */
export type TunnelState = "off" | "starting" | "on" | "missing" | "failed";

export interface TunnelStatus {
  state: TunnelState;
  /** The address other devices open, once there is one. */
  address: string;
  /** What went wrong, in a sentence. */
  problem: string;
}

/** Everything the PC's Settings page shows about playing from other devices. */
export interface RemoteStatus {
  hasPassword: boolean;
  on: boolean;
  /** The port the outside door answers on. Only programs on this PC can reach it. */
  port: number;
  /** Why the door could not be opened, if it could not. */
  doorProblem: string;
  /** True when the door has shut after too many wrong guesses. */
  shut: boolean;
  /** Wrong guesses in a row since the last right one. */
  wrong: number;
  /** Seconds until another try at the password is allowed. */
  waitSeconds: number;
  devices: RemoteDevice[];
  /** The newest first. */
  events: RemoteEvent[];
  tunnel: TunnelStatus;
  passwordMin: number;
  /** How many wrong guesses in a row start the first wait, and how many shut the door. */
  freeTries: number;
  shutAt: number;
}
