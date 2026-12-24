// What event messages remember, so the screen can draw them and undo can put
// the scene back exactly as it was.

/** Someone entered or left the scene. */
export interface CastEventData {
  personId: number;
  present: boolean;
  /** null means the person was not in the scene at all before this event. */
  before: { present: boolean; state: string } | null;
  /** True when the app added them because the narrator had them speak. */
  auto: boolean;
}

/** A scene began. */
export interface SceneEventData {
  sceneId: number;
  prevSceneId: number | null;
  /** Who was there when it began, by person id. */
  presentAtStart: number[];
  /**
   * Where and when it began. Kept apart from the scene itself, which the
   * player can change as time passes, so the story's record of how the scene
   * opened never shifts under the narrator.
   */
  start?: { place: string; storyTime: string; weather: string };
}
