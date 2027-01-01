# Making an extension

An extension is a repository on GitHub with two or three files in it:

- `cerberus.json`, which says what it is,
- one file of JavaScript,
- a style sheet, if you want one.

## cerberus.json

```json
{
  "format": 1,
  "name": "Word count",
  "version": "1.0",
  "about": "Counts the words of each reply.",
  "author": "You",
  "uses": ["story"],
  "code": "count.js",
  "style": ""
}
```

`uses` lists what it needs. The player reads this before putting it in, so ask
only for what you use:

| Word | What it allows |
| --- | --- |
| `story` | Hearing of the story, its replies and its people, and `cerberus.story()` |
| `send` | Changing a message before it is sent |
| `ai` | `cerberus.ask()` |

## The code

Your code runs in a page of its own, which the player sees under "Everything
else", Extensions. Build it with `document` as you would any page. It starts
when a story is opened and runs until the story is left.

```js
const line = document.createElement("p");
document.body.append(line);
cerberus.on("reply", (reply) => {
  line.textContent = reply.text.split(/\s+/).length + " words";
});
```

**What you can hear**, with `cerberus.on(name, function)`:

| Name | When | What you get |
| --- | --- | --- |
| `open` | A story is open | The story, as from `cerberus.story()` |
| `reply` | A reply is finished, or another version of it is picked | `{ id, text }` |
| `person` | Someone comes into the scene | Their page: `{ name, summary, look, voice, want, refuses, notes }` |
| `send` | The player has sent a message | `{ text, note }`. Return either or both to change them. You have five seconds, then it goes as it was. |

**What you can ask for.** Each gives back a promise:

- `cerberus.story()`: `{ title, world, you, scene: { place, time, weather }, people, lines }`. `lines` holds the newest hundred, each `{ id, by, text }`, with `by` either `"you"` or `"narrator"`.
- `cerberus.ask({ text, system })`: asks the player's AI and gives back its words. One question at a time. It costs the player money, and stops at their limit for the day.
- `cerberus.save(value)` and `cerberus.load()`: one value of your own, anything JSON can hold, kept between visits for all stories together.

When something is refused, the promise fails with the reason in words.

**Colours.** `--ground`, `--ink`, `--quiet`, `--edge` and `--accent` hold the
player's theme.

## What it can't do

It can't reach the internet or any address of Cerberus, load a picture or
script from elsewhere, open windows, or keep anything except through
`cerberus.save`. Pictures can stand in the code as `data:` addresses. The
player's private notes, and what the story keeps secret, are never in what you
get.

## Trying it and sharing it

In Settings, Extensions, "Bring one in from files" and choose the files
together. Do it again after each change.

To share it, put the files in a public repository and send the link. Add the
topic `cerberus-extension` to the repository and it is found by "Find some on
GitHub". Players get a new version only when they look for one.
