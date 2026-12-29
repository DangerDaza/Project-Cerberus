// A program that writes to a world without stopping, for the test that ends it
// by force. After each save it says aloud what is now safely kept.

import { writeSync } from "node:fs";
import { openWorldGraph } from "../../src/server/db/graphworld.ts";

const graph = openWorldGraph(process.argv[2]!);
let n = graph.things("Person").length;
for (;;) {
  n++;
  graph.transaction(() => {
    const id = graph.create("Person", { name: `Person ${n}`, notes: "x".repeat(4000) });
    const fact = graph.create("Fact", { text: `Fact ${n}` });
    graph.link("KNOWS", id, fact);
  });
  if (n % 40 === 0) graph.settle();
  writeSync(1, `${n}\n`);
}
