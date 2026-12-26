// What the screen asks the server about pictures. It never asks ComfyUI
// itself anything: only Cerberus knows where that is.

import type { ComfyFiles, ComfyTest, PictureJob, PicturesView, PortraitJob, WayCheck, WayInput } from "../../shared/pictures.ts";
import { call } from "../api.ts";

const way = (id: string): string => `/api/pictures/ways/${encodeURIComponent(id)}`;
const portrait = (id: string): string => `/api/pictures/portraits/${encodeURIComponent(id)}`;

export const pictureApi = {
  view: () => call<PicturesView>("GET", "/api/pictures"),
  /** Only what is sent changes. */
  setJob: (change: Partial<PictureJob>) => call<PicturesView>("PUT", "/api/pictures", change),
  setAddress: (address: string) => call<PicturesView>("PUT", "/api/pictures/address", { address }),
  test: (address: string) => call<ComfyTest>("POST", "/api/pictures/test", { address }),
  files: () => call<ComfyFiles>("GET", "/api/pictures/files"),

  addWay: (input: WayInput) => call<PicturesView>("POST", "/api/pictures/ways", input),
  changeWay: (id: string, input: WayInput) => call<PicturesView>("PUT", way(id), input),
  removeWay: (id: string) => call<PicturesView>("DELETE", way(id)),
  checkWay: (input: WayInput) => call<WayCheck>("POST", "/api/pictures/ways/check", input),

  portraitWords: (who: { look: string; summary: string }) => call<{ words: string }>("POST", "/api/pictures/portrait-words", who),
  drawPortrait: (words: string, wayId: string) => call<PortraitJob>("POST", "/api/pictures/portraits", { words, way: wayId }),
  portrait: (id: string) => call<PortraitJob>("GET", portrait(id)),
  portraitUrl: (id: string) => `${portrait(id)}/picture`,
  dropPortrait: (id: string) => call<{ ok: true }>("DELETE", portrait(id)),
};
