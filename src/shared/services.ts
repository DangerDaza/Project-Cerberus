// The parts of Cerberus that run without a window of their own, as the
// Settings page shows them.

/**
 * off: not running, and not meant to be. starting: asked for, not ready yet.
 * on: running. failed: it should be running and is not.
 */
export type ServiceState = "off" | "starting" | "on" | "failed";

export interface ServiceInfo {
  id: string;
  /** What it is called on the screen. */
  name: string;
  /** What it is for, in one sentence. */
  what: string;
  state: ServiceState;
  /** Where it stands right now, in a sentence. May be empty. */
  detail: string;
}

/**
 * How Cerberus was started. "window" is its own app window, with nothing else
 * on the screen. "console" is the older way: a console window that has to stay
 * open, and a tab in the browser.
 */
export type ShellKind = "window" | "console";

/** What closing the app window does. Only the app window reads it. */
export interface WindowChoices {
  /**
   * True: while playing from other devices is on, closing the window leaves
   * Cerberus running as an icon by the clock. False: closing always stops it.
   */
  stayForDevices: boolean;
}

export const WINDOW_DEFAULTS: WindowChoices = { stayForDevices: true };

export interface ServicesView {
  shell: ShellKind;
  /** Made up at every start. Tells this running Cerberus from any other on the PC. */
  instance: string;
  /** When this Cerberus started, as an ISO time. */
  since: string;
  services: ServiceInfo[];
  window: WindowChoices;
}
