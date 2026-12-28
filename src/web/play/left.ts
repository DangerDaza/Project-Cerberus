// Which story was open last, for as long as the app is: the world's own pages
// offer the way back to it.

let last: { worldId: string; storyId: number } | null = null;

export function noteStory(worldId: string, storyId: number): void {
  last = { worldId, storyId };
}

export const storyLeft = (): { worldId: string; storyId: number } | null => last;
