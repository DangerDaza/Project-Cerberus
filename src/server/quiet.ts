// Node prints a warning the first time its built-in SQLite is used on older
// versions, where it is still marked experimental. It is expected, and would
// only worry someone reading the window, so that one warning is left out.
// It has to run before the database code is loaded: see main.ts.

const original = process.emitWarning.bind(process) as (...args: unknown[]) => void;

process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
  const text = typeof warning === "string" ? warning : warning.message;
  if (text.includes("SQLite is an experimental feature")) return;
  original(warning, ...rest);
}) as typeof process.emitWarning;
