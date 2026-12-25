// What closing the window does.

export type CloseAction = "quit" | "hide";

/**
 * Closing the window stops Cerberus. The one exception: while playing from
 * other devices is on, a phone may be in the middle of a story, so Cerberus
 * goes on running as an icon by the clock, where it can be opened again or
 * quit.
 *
 * It never hides when it could not be found again (no icon by the clock), and
 * never when this window only shows a Cerberus that something else started,
 * since closing the window does not stop that one anyway.
 */
export function onClose(input: {
  /** True when this window started the story server itself. */
  owned: boolean;
  /** The player's choice in Settings. */
  stayForDevices: boolean;
  /** True when the door for other devices is open. */
  outsideOn: boolean;
  /** True when the icon by the clock could be made. */
  hasTray: boolean;
}): CloseAction {
  return input.owned && input.stayForDevices && input.outsideOn && input.hasTray ? "hide" : "quit";
}
