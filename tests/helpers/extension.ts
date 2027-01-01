// A small extension the tests put in. It writes down what it hears, tries the
// doors that should be shut, and uses each thing it may.

export const TRIAL = {
  manifest: JSON.stringify({ format: 1, name: "Trial", version: "1.0", about: "Writes down what it hears.", author: "Nobody", uses: ["story", "send", "ai"], code: "trial.js", style: "trial.css" }),
  style: "body { padding: 8px } </style><script>window.broken = 1</script>",
  code: `
const log = document.createElement("ul");
document.body.append(log);
const say = (text) => { const li = document.createElement("li"); li.textContent = text; log.append(li); };
const shut = async (name, job) => { try { await job(); say(name + " open"); } catch { say(name + " shut"); } };
(async () => {
  await shut("app", () => fetch("/api/state"));
  await shut("internet", () => fetch("https://example.com/"));
  await shut("page", () => parent.document.title);
  await shut("storage", () => localStorage.length);
  await shut("window", () => { if (!window.open("https://example.com/")) throw 0; });
  const count = ((await cerberus.load())?.count ?? 0) + 1;
  await cerberus.save({ count });
  say("opened " + count);
  say("unknown </script> word");
})();
cerberus.on("open", (s) => say("open: " + s.title + ", " + s.people.map((p) => p.name).join() + ", notes " + JSON.stringify(s).includes("privateNotes")));
cerberus.on("reply", (r) => say("reply: " + (r.text.length > 0)));
cerberus.on("person", (p) => say("person: " + p.name));
cerberus.on("send", (m) => ({ text: m.text + " (said twice)", note: "From the extension." }));
const b = document.createElement("button");
b.textContent = "Ask";
b.onclick = () => cerberus.ask({ text: "Say hello." }).then((t) => say("answer: " + (t.length > 0)), (e) => say("no: " + e.message));
document.body.append(b);
`,
};
