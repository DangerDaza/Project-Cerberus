// Run out of sight by the app window, when Cerberus was opened from its
// shortcut and the code is newer than what was last built. It builds, and
// ends with 0 when that worked. What it prints goes to Cerberus's log.
//
// It never fetches packages: that replaces the window's own program, which
// cannot be done while the window is open. The window hands that over to
// Cerberus.bat instead.

import { build } from "./prepare.mjs";

build();
