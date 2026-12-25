// Small words the pages about people's days share.

import { whereWords, type DayLineInput } from "../../shared/days.ts";

/** Where a line has someone, as the beginning of a line of its own: "Home, asleep in his chair". */
export function lineWords(line: Pick<DayLineInput, "place" | "doing">): string {
  return capital(whereWords(line));
}

export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** "Gwil", "Gwil and Wat", "Gwil, Wat and Lem". */
export function listed(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
