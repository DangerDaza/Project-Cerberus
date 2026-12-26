// The small made-up street most tests are played on: five people, four places
// and a first story. It is not one of the worlds Cerberus comes with.

import { readFileSync } from "node:fs";
import type { StarterWorld } from "../../src/server/db/starter.ts";

export const STREET = JSON.parse(readFileSync(new URL("../fixtures/street.json", import.meta.url), "utf8")) as StarterWorld;
