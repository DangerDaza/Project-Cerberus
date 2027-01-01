import type { WorldDb } from "./db/worlddb.ts";

/** Why someone can't be deleted: a story can't lose the one who is played in it. Nothing when they can. */
export function whyNotDeleted(w: WorldDb, personId: number): string | null {
  const person = w.getPerson(personId);
  const played = person ? w.storiesPlayedBy(person.id).filter((s) => !s.deleted) : [];
  const yours = played.find((s) => !s.sealed);
  if (yours) return `${person!.name} is who you play in "${yours.title}". A story can't lose the one you play: delete that story first, or keep ${person!.name}.`;
  return played.length > 0 ? `${person!.name} is who Cerberus plays in the story it keeps beside yours, so ${person!.name} can't be deleted.` : null;
}
