// Starts Cerberus on this PC.
//
// The quiet filter has to be in place before the database code is even
// loaded, so the rest of the app is loaded in a second step.

import "./quiet.ts";

await import("./start.ts");
