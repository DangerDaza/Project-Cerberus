// Look something up in the rule book from the command line.
//
//   npm run rulebook -- fireball           prints the best match in full, then the other matches
//   npm run rulebook -- "bag of holding"
//   npm run rulebook -- --kind spell wall  only spells
//   npm run rulebook -- --list fire        only the list of matches
//   npm run rulebook                       what the book is and what it holds
//
// The app does not need to be running, and no AI is asked anything.

import type { RuleKind } from "../../shared/rulebook.ts";
import { RULE_KINDS, Rulebook } from "../rulebook/library.ts";

const argv = process.argv.slice(2);
let kind: RuleKind | "section" | undefined;
let listOnly = false;
const words: string[] = [];
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i] ?? "";
  if (arg === "--list") listOnly = true;
  else if (arg === "--kind") {
    const value = argv[++i] ?? "";
    const found = value === "section" ? "section" : RULE_KINDS.find((k) => k === value);
    if (!found) {
      console.error(`"${value}" is not a kind. The kinds are: ${RULE_KINDS.join(", ")}, section.`);
      process.exit(1);
    }
    kind = found;
  } else words.push(arg);
}

const book = Rulebook.load();
const info = book.info();

if (words.length === 0) {
  console.log(`\n${info.name}\n`);
  for (const [name, n] of Object.entries(info.counts)) console.log(`  ${String(n).padStart(7)}  ${name}`);
  console.log("\nChapters:");
  for (const chapter of info.chapters) console.log(`  ${chapter.title} (page ${chapter.page})`);
  console.log(`\n${info.attribution}\n`);
  process.exit(0);
}

const hits = book.search(words.join(" "), { kind, limit: 15 });
if (hits.length === 0) {
  console.log("\nThe rule book has nothing on that.\n");
  process.exit(0);
}

const [best, ...rest] = hits;
if (best && !listOnly) {
  const view = best.kind === "section" ? book.section(best.id) : book.entry(best.id);
  if (view) {
    console.log(`\n${best.kind === "section" ? best.chapter : best.kind}, page ${best.page}\n`);
    console.log(book.textOf(view));
  }
}
const others = listOnly ? hits : rest;
if (others.length) {
  console.log(listOnly ? "" : "\nAlso:");
  for (const hit of others) console.log(`  ${hit.name}  (${hit.kind === "section" ? hit.chapter : hit.kind}, page ${hit.page})`);
}
console.log(`\n${info.attribution}\n`);
