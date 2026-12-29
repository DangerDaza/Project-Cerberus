// The few messages the app window and its hidden story server send each other.

/** From the story server to the window. */
export type FromService =
  | { type: "ready"; port: number; instance: string; dataDir: string }
  | {
      type: "failed";
      /** "port": its port is taken. "running": another Cerberus already works on these worlds, at `port`. "engine": the database does not load on this PC. */
      code: "port" | "running" | "engine" | "other";
      port: number;
      /** A sentence for the player. */
      message: string;
    }
  | { type: "stopped" }
  /** The code on this PC was updated: start the whole app over, so the new version runs. */
  | {
      type: "restart";
      /** True when nobody is at the PC to answer a question: it was asked for from another device. */
      unattended?: boolean;
    };

/** From the window to the story server. */
export type ToService = { type: "stop" };
