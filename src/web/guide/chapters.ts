// The guide: what Cerberus does, in plain words, a short chapter to a part.
//
// It is data, so that a new part of the app adds a chapter by adding one
// entry here and nothing else. A chapter says what the part is for, what it
// does while you play, and where it is found. It never teaches how the code
// works.
//
// In a line of text, *stars* mark the words a screen shows (a page, a button),
// and [[id|words]] is a way to another chapter.

import type { Part } from "./has.ts";

export type GuideBlock =
  /** A paragraph. */
  | { p: string }
  /** A small heading inside a chapter. */
  | { h: string }
  /** Things side by side, in no order. */
  | { list: string[] }
  /** Things to do, in order. */
  | { steps: string[] }
  /** Where the part is found in the app. */
  | { where: string }
  /** Something to know before trusting it: how much it has been played. */
  | { young: string };

export interface GuideChapter {
  /** Its address: #/guide/<id>. Never changed once people may have kept it. */
  id: string;
  title: string;
  /** One line, shown beside the title in the list of chapters. */
  line: string;
  /** The chapter is only shown in a copy of Cerberus that has this part. */
  needs?: Part;
  body: GuideBlock[];
}

export interface GuideGroup {
  title: string;
  chapters: GuideChapter[];
}

const STAND_IN = "This part has so far been played mostly with a scripted stand-in, not at length with a real AI.";

export const GUIDE: GuideGroup[] = [
  {
    title: "Begin here",
    chapters: [
      {
        id: "start",
        title: "The short version",
        line: "What Cerberus is, and the three things to do first.",
        body: [
          { p: "Cerberus is a place to play stories. You write what one person does and says. A narrator writes the world around them: everyone else, every place, and everything that happens." },
          { p: "The name is the dog with three heads. The narrator is one of them. Beside it are two more, Evil and Chaos, which never write a word of the story. Now and then one of them hands the narrator a single thing to bring in. They are there so that a story does not settle into the same few beats." },
          { h: "What sets it apart from a chat with an AI" },
          {
            list: [
              "*It remembers.* After every reply the facts are written down as notes you can read and correct, and the right ones are handed back when they matter. See [[memory|Memory]].",
              "*Characters have rules.* Someone can be hurt, frightened, lying, or on the way to becoming someone else, and the app holds them to it. See [[people|Characters with rules]] and [[secrets|What people hide]].",
              "*The world moves.* Plots run on the story's own clock whether or not you are in the room, and news of them reaches you only the way it would reach the person you play. See [[moves|A world that moves]].",
              "*It gives the AI something to work from.* Wherever a story could go flat, the app hands over something specific that was written beforehand, and never asks the AI to make trouble up from nothing. See [[heads|The two heads]].",
            ],
          },
          { h: "To begin" },
          {
            steps: [
              "Connect an AI. See [[ai|Connecting an AI]].",
              "Open a world and press *Start the first story*. See [[worlds|Worlds, stories and scenes]].",
              "Write on the last line of the story and press Enter. See [[story|The story screen]].",
            ],
          },
          { young: "Cerberus is still being built. Some parts have been played a great deal and some hardly at all. Where a part is young, its chapter says so." },
        ],
      },
      {
        id: "ai",
        title: "Connecting an AI",
        line: "Cerberus has no AI of its own. Four ways to reach one.",
        body: [
          { p: "Cerberus does not come with an AI. It reaches one you choose, and that AI writes the story. You can connect more than one." },
          {
            list: [
              "*Claude through a proxy.* A proxy running on this PC that speaks Claude's format. You give its address.",
              "*Claude with an API key.* Straight to Anthropic, billed to your own key.",
              "*A local or other AI.* Ollama, LM Studio, KoboldCpp, or any service that answers the OpenAI way. You give its address, and a key if it wants one.",
              "*The stand-in.* A script with no AI behind it. It costs nothing and is there for trying the screens. What it writes is not a story.",
            ],
          },
          { p: "Press *Test* before you save. It sends one short message and says in plain words what came back, or what went wrong and what to do about it." },
          { p: "Every job can have an AI of its own: the narrator, the note-taker, each of the two heads, and the pretend player. A cheaper or a local AI does well for the small jobs, and the narrator is where quality shows." },
          { p: "A key is kept on this PC and nowhere else. After you save it, it is never shown again, only its last few characters, so that you can tell keys apart. That is true on your phone as well." },
          { where: "*Settings*, under *AI connections*. The parts below it choose which AI does which job." },
        ],
      },
      {
        id: "story",
        title: "The story screen",
        line: "One column of words. You write on its last line.",
        body: [
          { p: "A story is one column of words, set out in rows. What someone says is a row with their picture beside it and their name over it. Narration is a row with neither. Your own lines sit under the name of the person you play." },
          { p: "There is no message box. You write on the last line of the story. *Enter* sends. *Shift+Enter* starts a new line. Typing while nothing is chosen goes to the line." },
          { p: "A line you have begun and not sent is kept. It is still on the line after the window is closed, and it follows you: a line begun on the PC is on the phone when you open the story there, and sending it from either takes it off both." },
          { p: "A story that has gone on for a long time opens at its newest hundred lines, so it stays as quick as a new one. *Show earlier* above them brings back a hundred more, and *Show all* the whole of it. Whenever you have scrolled up, the round arrow at the bottom right takes you back to the newest words." },
          { p: "*Where you left off* is off until you switch it on in *Settings*. With it on, a story you open six hours or more after its last line begins with a few quiet lines over your own: how long ago you were here, what the scene before this one came to, your last line, and what is still open." },
          { h: "Under the line" },
          { p: "The words under the line come in three groups. The first row is for the story as it stands: send, or do something to the last reply. After it come what you can add to your own line, and what is rolled." },
          { p: "On a phone three words stand there: *Roll*, *Fight* and *More*, as far as your world has them. *More* brings up all the others from the bottom of the screen. While a fight is on, *Attack* stands where *Roll* did." },
          {
            list: [
              "*Another version* has the narrator write the last reply again. The earlier versions are kept, and you can go back to one.",
              "*Edit* lets you change the last reply's words yourself.",
              "*Continue* carries on a reply that stopped early.",
              "*Undo* takes back the last exchange, and with it everything the app learned from it. *Put it back* then stands beside it until the story moves on, and returns exactly what Undo took off.",
              "*Other tellings* stands there when you have taken turns back and played on differently, and goes back to the turns you left. The telling you were in is kept in its place, until the scene ends. It is off until you switch it on in *Settings*, under *The telling you left*.",
              "*Private note to narrator* adds a line that only the narrator reads, for this one message.",
              "*Ideas* offers three things the person you play could do now, when you are stuck. They open on a page of their own: press one to put it in your message, or the X to go back without. Nothing is sent until you send it. It is written from what you have been shown and nothing else, so it cannot give anything away. It is off until you switch it on in *Settings*, under *Ideas for what to do next*.",
              "*Roll* opens a screen where a die is thrown. The result goes into the story and the narrator has to write from it. In a world played by the rule book the screen fills itself in from the story, *Attack* and *Cast* open screens that do the same, and *Hit Points*, *Rest*, *Features*, *Belongings* and *Fight* open on what is most likely wanted, going by the line you have begun.",
            ],
          },
          { h: "Everything else" },
          { p: "*Tab* opens the other pages of a story, at the one you last used: the [[atlas|Atlas]], who is here, find in the story, and the prompt inspector. *Esc* comes back to the story. On a phone, or in a narrow window, *Atlas* and *Everything else* at the top right do what Tab does." },
          { p: "The *Prompt inspector* is what is behind the words: what the last reply was made from, everything that was sent to an AI, and what it all took and cost. *Who is here* shows the scene, and is where you end it." },
          { p: "*Find in the story* lists every line that has a word, a name or a few words in a row, the newest first. Press one and the story opens at that line, with the words marked in it." },
          { h: "Colour" },
          { p: "Whatever theme is on, the app is one ground and a few greys of ink. Colour means one thing: a head changed the story. Words Evil caused are red and words Chaos caused are blue." },
          { where: "Open a story from its world's *Stories* page. *Continue where you left off* on the front page, and *Continue* on the Worlds page, go back to the one you left off in." },
        ],
      },
      {
        id: "worlds",
        title: "Worlds, stories and scenes",
        line: "A world is one file. Stories in it share its people and places.",
        body: [
          { p: "A *world* holds people, places, and everything that has happened. It is saved as one file on this PC. A *story* is set in a world and follows one person, the one you play. Several stories can be set in the same world, and what one of them shows can become news in another." },
          { p: "A story is made of *scenes*. A scene ends when you say so, with *End the scene* under the line you write on, or on the page *Who is here*. It is offered when the story has come to another day. That is the moment the app catches up: a short account of the scene is written for memory, talk passes from one person to the next, and the wider world moves on." },
          { h: "The worlds that come with Cerberus" },
          {
            list: [
              "*Greywether.* Low fantasy. A toll town under a mountain pass, in the last weeks before the snow closes it.",
              "*Halfway.* Science fiction. The station at the midpoint of a cable to orbit, a mystery in its dock, and an argument about who owns it.",
            ],
          },
          { p: "Both come with plots that have already begun, things their people hide, and talk whose truth is written down. When you make one, *Keep its secrets from me* puts all of that in sealed: the story uses it and no page shows it, so you find out by playing. Untick it and everything is on the world's pages, to read and to change." },
          { h: "A world of your own" },
          { p: "*New world* on the Worlds page starts an empty one. Give it a name and say what it is: the place, the time, the tone, what is and is not possible. The narrator reads that before every reply. Then add its people and its places, each on a page of its own." },
          { p: "*World builder* is the last chapter of a world's Atlas. Write a line or two about the world and press *Suggest*: one request to the note-taker's AI comes back with people, places, Knives, chance cards and plots. Only what you tick is added. It is there because a story in an empty world tends to go the same way every time." },
          { where: "The *Worlds* page lists them. A world has its *Stories*, and its *Atlas* with everything else. On a phone both stand along the top, with Characters and Places. *New character* on the front page opens the form for someone new in the world you last played." },
        ],
      },
    ],
  },
  {
    title: "What the app keeps for you",
    chapters: [
      {
        id: "atlas",
        title: "The Atlas",
        line: "Everything about a world, with a place for each thing.",
        body: [
          { p: "The Atlas is one book with a chapter for everything a world has. *Characters and places*: who lives there, where, who is tied to whom, who has what. *The story so far*: the scene tracker, quests, what you have heard, what is remembered, the world's history. *In motion*: big changes, plots, rumours, revenge. *Rules and lore*: lorebooks, the rule book, Knives and chance, and what the world is." },
          { p: "The box at the top finds anyone or anything in all of it: type a name or a word and press what it found. What a world keeps sealed is never found, and nothing says it is there." },
          { p: "Opened from a story, the Atlas lies over it. The story goes on behind it, and *Esc*, or *The story* on a phone, goes back to where you were." },
          { h: "More than one world" },
          { p: "*World*, at the top of the Atlas and of *Settings*, turns to another world. Each world has settings of its own: what you change under *This world* changes that world and no other. What is under *Every world*, such as the look and the AI connections, holds everywhere. *Copy settings from another world* sets one world as another is, and a new world asks which one to start like." },
          { where: "*Atlas*, among the words on every page, and at the top of a story on a phone. In a story on a PC, *Tab*." },
        ],
      },
      {
        id: "memory",
        title: "Memory",
        line: "Notes of what the story established, which you can read and fix.",
        body: [
          { p: "After every reply, a note-taker writes down what the reply established: one sentence for each fact, who it is about, who knows it, when it became true in the story, and the words it came from. A note whose words are not really in the message is thrown out." },
          { p: "Before each reply, the notes that bear on the moment are handed to the narrator: the ones about the people present, the place, and what was just said. When a scene ends, a short account of it is written, and older scenes are sent as their accounts instead of word for word. That is how a long story stays in reach." },
          { p: "Nothing here is hidden from you. On a world's *Memory* page you can search the notes, change one, pin it so that the narrator is always told, mark it as no longer true, remove it or put it back, add your own, and rewrite a scene's account. *Undo* and *Another version* take a reply's notes away with it." },
          { h: "Search by meaning" },
          { p: "Notes are found by the words they share with what was just said. Search by meaning adds a second look behind that: a small model reads every note once and keeps a fingerprint of what it means, so a question finds an answer that uses none of its words. It runs inside Cerberus, it is not one of your AIs, and nothing is sent anywhere. It is off until you switch it on, and its model is fetched once, when you press Download." },
          { where: "*Memory* in the Atlas, and in *Settings*: *The note-taker* and *Search by meaning*." },
        ],
      },
      {
        id: "quests",
        title: "Quests",
        line: "Debts, promises and goals, kept as quests that only you can close.",
        body: [
          { p: "A debt, a promise or a goal that comes up in the story becomes a quest. The page *Quests* lists what is owed, what is promised and what is aimed for." },
          { p: "The story never closes one by itself. When a reply shows a debt paid, a promise kept or broken, or a goal reached or given up, a question appears above the line you write on, with the line of the story that shows it. Nothing is closed until you say yes." },
          { p: "You can also write a quest by hand, change its words or its kind, close it, open it again, or take it off the list." },
          { p: "A debt left unpaid for three scenes, or a promise that was broken, does not just sit there. It is offered to Evil as a Knife. See [[knives|Knives and chance cards]]." },
          { where: "*Quests*, among a story's other pages." },
          { young: STAND_IN },
        ],
      },
      {
        id: "tracker",
        title: "The scene tracker",
        line: "The clock, the place, the weather and who is here, kept from what the story shows.",
        needs: "tracker",
        body: [
          { p: "The scene tracker keeps the scene from what the story shows. After every reply a reader of its own goes over what was written and reports only what changed: how much time went by, where the story is now, the weather, who came and who went, and for each person there what they are doing and how they look." },
          { p: "Every change has to quote the words of the story that show it, and a change whose quote is not really there is thrown out. The clock is never turned back." },
          { p: "You are never asked for a date. A new story starts where its world has got to, and the clock follows what you write: to let time pass, write \"three days later\". In a world with no dates of its own the days are counted, from Day 1." },
          { h: "Two views" },
          {
            list: [
              "*With the story.* One grey line above the line you write on says when, where, the weather and who is here. It leads to *Who is here*, where everything the scene tracker keeps is set out with the words that showed it.",
              "*Scene tracker.* A page of its own: the scene, the places close by and further off, who was last seen where, the plots and how far along each is, and the news that has reached this story.",
            ],
          },
          { p: "Anything it keeps can be written over by hand, and *Fix* holds a line as it is until you let it go. A world can have it keep more under *Fields of your own*: the moon, a wound, what is left in the purse." },
          { p: "Nothing in it is anyone's thoughts, and nothing sealed is ever shown." },
          { p: "When it has missed replies, because it was switched off, its AI gave no answer, or the story is older than the scene tracker, *Who is here* says how many and offers *Read them now*. It reads them oldest first while you go on playing, and anything you set by hand since then still stands." },
          { p: "*How it came to be so* is switched off to begin with. Ticked in *Settings* under *Scene tracker*, it adds a section to the end of the *Scene tracker* page: for each person and place of the story, every change the scene tracker wrote down, newest first, with the words that showed it. Pressing a change opens the story at that line. It holds only what the story you are playing has shown, and it asks no AI anything." },
          { where: "The line above where you write, and *Scene tracker* among a story's other pages." },
          { young: STAND_IN },
        ],
      },
    ],
  },
  {
    title: "Characters",
    chapters: [
      {
        id: "people",
        title: "Characters with rules",
        line: "Tags and phases: how someone must act, and who they become.",
        body: [
          { p: "A person in a world is more than a description. Each has a page: what they look like, how they talk, a few lines in their voice, what they want, and what they will not do. The narrator reads the pages of whoever is in the scene." },
          { p: "The *Characters* page shows everyone as a portrait. Press one to open their page: the portrait on one side, and what they are on tabs. *Identity* is who they are and what they want. *Appearance* has their picture, how they look, and the colour their words are drawn in. *Dialogue* is how they talk, *Description* everything else and their lorebooks, *Secrets* their phases and what they hide, *Voice* how they are read aloud. In a world played by the rule book, *Attributes* has their class, their sheet and what they carry." },
          { p: "The enemies a fight brings in are kept apart, under *Enemies from fights* at the foot of the Characters page, and out of the lists you pick people from. *Keep in Characters* on one of them puts them with everyone else." },
          { h: "Tags" },
          { p: "A person can be Hurt, Frightened, Jealous, Exhausted and so on. A tag is not a mood. It is a rule of behaviour: one thing they must do, one thing they cannot, and a clear ending. When someone has several, the app decides which one governs, and the narrator is told only the result. Some are always on, such as Secretive, and run beside all the others." },
          { p: "Tags are given and taken away on the page *Who is here* while you play. In a world played by the rule book the same button also gives the book's own conditions, such as Poisoned, and those keep their name. The person you play gets only the bodily ones: the app never tells you how your own character feels." },
          { h: "Phases" },
          { p: "A person can be someone else later in the story. Each phase says what they want and how they act, and a turning point moves them to the next when a scene ends. The narrator is shown only the phase a person is in, never an earlier or a later one, so it cannot play ahead and cannot hint at what it was not told." },
          { h: "How they get on" },
          { p: "Everyone the narrator plays has three numbers for each person they have met: how well they know them, how far they trust them, and how much they like them. They move after each scene two people were in together, by how the scene went for that side. Trust is slow to come and quick to go, and a betrayal is kept as a grudge until you let it go. If you meet them again after a month or more, how they take it depends on who they are. Some forgive, some are still angry, some want something from you first, and not everyone who smiles means it. When their page doesn't say how they would be, the app rolls for it, and tags such as Vengeful or Forgiving tilt the roll. The player's own character has no numbers: what you feel is yours." },
          { p: "The narrator is never told a number. It is told how this person acts with a stranger, with someone familiar or with someone close, in the words you wrote or had written for them, and what happened the last time they met. The *Relationships* tab of their page shows each number over time and what moved it, and any of them can be set by hand. Some tags change the speed: someone lonely warms fast, someone paranoid is slow to trust." },
          { h: "Handing someone on" },
          { p: "*Export as a file* on a person's page makes one file of them, a picture that carries the whole character when they have one. Bring it in on another world's *Characters* page, or give it to a friend. Their tags that are always on, their phases and what they hide go with them. Your own notes, their rule book sheet and everything a story did to them stay." },
          { where: "A world's *Characters* page for who they are. *Who is here*, among a story's other pages, for tags and phases in play." },
          { young: STAND_IN },
        ],
      },
      {
        id: "secrets",
        title: "What people hide",
        line: "Lies with rules, things to find, talk that bends, and reading a face.",
        body: [
          { h: "What they hide" },
          { p: "A person can hide up to three things. For each you write what is really so, what they say in its place, and what they will admit if pressed. The narrator is told what they answer and never the truth, so it cannot let the truth slip. A liar is honest about everything else, which is what keeps one from giving themselves away by lying about something simple." },
          { h: "What can be found" },
          { p: "What bears on a hidden thing is written beforehand: what it is, where it is, and the ordinary explanation it has. The app decides when the story is in the right place for it to turn up. Only proof brings the truth out, and for proof you can write what it shows, so the narrator does not have to make up what the letter says." },
          { h: "Rumours" },
          { p: "Under *Rumours*, in the Atlas, you write a piece of talk: how it is told, what is really so, who started it and who has heard it. Each time a scene ends it passes to one more person, and dice decide whether it grows, gains someone to blame or changes a detail on the way. The narrator is told only what one person has heard, never whether it is so." },
          { h: "What you have heard" },
          { p: "A page of that name lists everything someone told the person you play, under their name. You can read each speaker once, as they say it. The app rolls a die you never see and tells you whether they seem to believe it or are keeping something back. It reads the person, not the thing said: it never tells you whether something is true." },
          { h: "The Knife" },
          { p: "One person's sealed secret, run by the app from its first small sign to its proof. Its steps are taken by the count of scenes, each written from something the story already has on record. Nothing on any screen says that one exists." },
          { where: "On a world: *Characters* (what each one hides) and *Rumours*. In a story: *What you have heard*." },
          { young: STAND_IN },
        ],
      },
    ],
  },
  {
    title: "The other two heads",
    chapters: [
      {
        id: "heads",
        title: "The two heads",
        line: "Evil and Chaos: quiet most of the time, and working from what is already true.",
        body: [
          { p: "Beside the narrator there are two more heads. *Evil* brings in trouble that someone means. *Chaos* brings in luck, good as often as bad. Neither writes a word of the story. Now and then one of them hands the narrator a single thing to bring into the next reply. Most of the time they do nothing." },
          { p: "Each works from material that was written beforehand. See [[knives|Knives and chance cards]]. Only a head with nothing left to use makes something up." },
          { h: "When each one acts" },
          {
            list: [
              "Every reply gets two scores from 1 to 10: how tense it is, and how well things go for your character. You can correct a score.",
              "*Evil* acts when things have gone well for too long. It also has a small chance after every reply, so you never know for certain.",
              "*Chaos* acts when the story has been calm for a few replies.",
              "Each of them rests for a while after it has done something, and only one acts at a time.",
            ],
          },
          { h: "Evil's bargain" },
          { p: "When your character loses something that matters, smoke may fill the screen. Evil holds out two ways to have it back, and each has a price that you are told only after you have chosen. Somebody your character knows pays it, within a few replies. You can walk away, and then the loss stays. It is rare. *Settings* has a switch for it, under the two heads." },
          { h: "When a secret comes out" },
          { p: "With each thing a person hides you can write what they do once it is out, and a second line in case the first has become impossible. When the truth comes out, the next reply shows it done. It was decided beforehand, so nobody talks the villain out of it." },
          { h: "Seeing what they did" },
          { p: "In the story, words a head caused are in its colour: red for Evil, blue for Chaos. *The two heads* in *Settings* shows all of it, for the story you came from: the scores, how far each head has counted, the dice, the pieces a head was handed, what it made of each, which ideas were thrown out and why, and the note the narrator got." },
          { p: "Three words judge each thing a head did. *Good* is a record. *Stale* puts that piece away for every story in the world. *Too much* doubles that head's rest. On the same page you can change the numbers the heads run on, put both to sleep, or hide what they are doing so that you play without knowing what is coming." },
          { where: "*Settings*, under *The two heads*: whether they are awake in this world, how often they act, which AI thinks for each, and what they have been doing." },
          { young: STAND_IN },
        ],
      },
      {
        id: "knives",
        title: "Knives and chance cards",
        line: "The material the two heads work from. Without it they have to make things up.",
        body: [
          { p: "The heads are only as good as what they are given. A world with no Knives and no chance cards has two heads that make things up, and what they make up is more alike from one time to the next." },
          { h: "Knives" },
          { p: "A Knife is one true thing about a person that could turn on them: a debt, an enemy, a wrong they did, a habit that will catch up with them. Evil works from these. Write them as facts, not as events. \"Owes forty crowns to a man who has stopped asking politely\" is a Knife. \"Gets attacked\" is not." },
          { h: "Chance cards" },
          { p: "A chance card is one thing that can simply happen in this world, marked as good luck or bad: a bridge is out, a letter arrives a week late, a stranger pays for the round. Chaos works from these, and from pairs of things the story has already shown that have nothing to do with each other." },
          { h: "Earned in play" },
          { p: "A debt left unpaid for three scenes, or a promise that was broken, is offered to Evil as a Knife. It is not used until you say yes." },
          { p: "The two worlds that come with Cerberus have theirs written already, and they are always in the open, whether or not the world keeps its secrets: they are yours to read, change and add to." },
          { where: "A world's *Knives and chance* page." },
        ],
      },
    ],
  },
  {
    title: "A world that moves",
    chapters: [
      {
        id: "moves",
        title: "History, and what reaches you",
        line: "One dated list for the world, and one question for each story.",
        body: [
          { p: "A world keeps one dated list of what has happened in it. A line gets there in three ways: a story showed it, a plot's step came due, or you wrote it." },
          { p: "For each story the app then asks one question: would this reach the person you play?" },
          {
            list: [
              "It happened where the scene is: it is in plain sight.",
              "It happened in the same part of the world: it is the talk of the place within hours.",
              "It is about someone your character knows, or someone with them knows: word is sent, and takes days.",
              "It is news for the whole world: about a week.",
              "It is dated later than your story's clock, or only those who were there know: it does not arrive. A secret can still reach you through someone who was there.",
              "Your character was there, in another story you played as them: it is not news. They know it already, and their memory brings it along.",
            ],
          },
          { p: "So the far side of the world can burn and your story hears nothing, until the day it would. Say what each place is inside, on the *Places* page: a room in a hall, the hall in a city. Everything inside one city is near, and the next city is not, even in the same region." },
          { where: "A world's *History* and *Places* pages. In a story, *Big changes*." },
          { young: STAND_IN },
        ],
      },
      {
        id: "web",
        title: "Relationships",
        line: "Who is what to whom, who has what, who would want revenge, and what happened somewhere.",
        body: [
          { p: "A world keeps the links between its people, places, factions and things. An AI works out the first ones from what you wrote about the world, before you play, and after each reply it adds what the story showed. Every story in the world shares them." },
          {
            list: [
              "*Relationships.* A picture of who is tied to whom. Choose what is on it: people, factions, places, things and stories. *More filters* leaves out sorts of link, such as family or bad blood, or shows only what one story brought.",
              "Press anyone or anything on it to see what is theirs, to show only what is around them, or to ask how they are connected to someone else. A link can be added, put right or taken away by hand.",
              "*Inventory.* Everything anyone is known to have. Type *mace* and you see everyone who has one.",
              "*Revenge.* When someone dies, who would want an answer for it and what they are to the one who died. Only people who could have heard are named, and word takes time to travel.",
              "*What happened here*, on the *Places* page. Everything that ever happened in one place, in every story of the world. A person's page has the same for them.",
            ],
          },
          { p: "The narrator is told how the people in the scene are tied. It is also told what someone lived through in an earlier story, so they remember it when you meet again." },
          { p: "Nothing sealed is on these pages, and nothing on them says that something was left out." },
          { p: "It costs one small AI request with each reply, and one when a world's links are first worked out. *Settings*, under *Links*, switches it off." },
          { where: "A world's *Relationships*, *Inventory*, *Revenge* and *Places* pages." },
          { young: STAND_IN },
        ],
      },
      {
        id: "word",
        title: "Reputation",
        line: "What your character does gets about, and who has heard of it. Off until you switch it on.",
        body: [
          { p: "The same question as in [[moves|History, and what reaches you]], turned round: would this, which your character did, have reached the person now in front of them? With it on, the narrator is told the answer for everyone in the scene." },
          {
            list: [
              "Where it happened, the place talks within the hour.",
              "In the same part of the world it takes a few hours.",
              "Someone who knows your character, or anyone else it is about, has word of it in a few days, wherever they are.",
              "News for the whole world takes about a week.",
              "Anyone else never hears. A stranger who has heard nothing does not know your character's name.",
            ],
          },
          { p: "Someone you have met before gets only what has reached them since you last met. What a line leaves out, nobody hears: people can know that a window was broken and not who broke it. Give each place the part of the world it is in, on a world's *Places* page, or every place counts as near every other." },
          { p: "The page shows who has heard what, and what only those who were there know. *Hush it up* keeps a thing to them from then on, and *Let it get about* does the opposite. Both hold for every story in the world." },
          { p: "No AI is asked anything for this. It adds a few lines to what the narrator is sent with a reply." },
          { where: "The switch is in *Settings*, under *Reputation*. Once it is on, the Atlas has a chapter of the same name." },
          { young: STAND_IN },
        ],
      },
      {
        id: "days",
        title: "Schedules",
        line: "Where people usually are, hour by hour. Off until you switch it on.",
        body: [
          { p: "Left to itself, a story leaves its people standing where you last saw them. With this on, each of them can have a day: a few lines of where they are and what they are at, by the hour and the day of the week." },
          { p: "The app works out who would be where at the hour your story has come to, and tells the narrator what bears on the scene:" },
          {
            list: [
              "who here is at their own work, and until when;",
              "who here has somewhere else to be, now or within the hour;",
              "who might walk in, because their day has them here;",
              "that a place is empty at this hour, and who is there next;",
              "where someone you have just spoken of would be.",
            ],
          },
          { p: "It is habit and not fact: what the story shows always wins. When somebody moves house or loses their work, change their day yourself. It does not change on its own." },
          { p: "You can write the days by hand. Or tick some people and have them written for you, which makes one request to the note-taker's AI each time you press the button. You see what came back first, and nothing is saved until you keep it. Nothing else here asks an AI anything; it adds a few lines to what the narrator is sent with a reply." },
          { p: "When you begin a story or a scene, a line under *Who is there* says whose day has them at that place then. Press it to tick them." },
          { where: "The switch is in *Settings*, under *Schedules*. Once it is on, the Atlas has *Schedules* and *At this hour*." },
          { young: STAND_IN },
        ],
      },
      {
        id: "plots",
        title: "Plots and big changes",
        line: "What is moving whether or not anyone is in the room.",
        body: [
          { h: "Plots" },
          { p: "A plot is something that goes forward by itself: who is behind it, what they want, and its steps, each a number of days after the one before. A step happens when your story's clock passes its day. Plots close to the scene move with every reply. The rest of the world moves when a scene ends." },
          { p: "A plot does not wait for you and does not aim at you. If you are there when a step happens, you see it. If you are not, you hear of it the way anyone would, or not at all." },
          { h: "Big changes ask first" },
          { p: "A death, a war, a destroyed place: anything marked big waits for your answer. When a scene ends, a line under the story says how many are waiting, and so do the words *Big changes* among the story's other pages. Each one says where and when, who, what caused it, and how your character would hear. It has four answers: let it happen, change it, not now, never. Small things flow without asking." },
          { h: "A story the app plays" },
          { p: "Under a world's stories you can start a second story that the app plays by itself, with a pretend player. It plays one scene each time one of yours ends. You cannot read it. What it does reaches your story the way anything else does." },
          { where: "A world's *Plots* page, and *Stories* for the second story. In a story, *Big changes*." },
          { young: STAND_IN },
        ],
      },
    ],
  },
  {
    title: "Making it yours",
    chapters: [
      {
        id: "extras",
        title: "What is off until you switch it on",
        line: "The extras, what each one does, and which of them ask an AI for more.",
        body: [
          { p: "Some parts of Cerberus add something to a story that not everyone wants. They are off to begin with, and nothing of them shows until you tick them. Try one at a time: it is easier to tell what it changed." },
          { h: "These ask no AI for anything" },
          {
            list: [
              "*Reputation.* People have heard what your character did, or have not, by distance and time. See [[word|Reputation]].",
              "*Schedules.* People have a day by the hour, and the narrator is told who would be where. See [[days|Schedules]].",
              "*Where you left off.* A few lines when you come back to a story after hours away.",
              "*The telling you left.* Take turns back, play on differently, and still go back to the turns you left.",
              "*How it came to be so*, under *Scene tracker*. How each person and place changed over the story, with the words that showed it.",
              "*Comfort.* Bigger letters, more room, less motion, and help for a keyboard or a screen reader. See [[comfort|Comfort]].",
            ],
          },
          { h: "These ask an AI for more" },
          {
            list: [
              "*Ideas.* Three things your character could do now. One request each time you press it.",
              "*Fresh material.* Two switches against habits in the writing. Giving people their own ways is one request for each person, once. Cutting worn phrases asks nothing.",
            ],
          },
          { p: "Reading aloud, under *Voices*, is off as well. *Made-up people* is on: someone the narrator makes up and keeps using gets a page of their own, for one request each. *Made-up places* is on too: a tavern the story goes to, or names twice, joins the world's *Places*, and asks for nothing extra." },
          { p: "To find any setting, type a word of it in *Search settings*, at the top of the list in *Settings*." },
          { where: "*Settings*, each under its own name. Most are in the group *Extras*." },
          { young: "Most of these have been tried mostly with a scripted stand-in, not at length with a real AI." },
        ],
      },
      {
        id: "presets",
        title: "Presets",
        line: "A panel of switches for how the story is written. Or take the panel out.",
        body: [
          { p: "A preset is a way of writing, saved under a name. Each world picks one on its *About this world* page. What the narrator's job is stays the same whichever is picked: memory, what is sealed and the two heads do not depend on it." },
          { h: "The standard panel" },
          { p: "A preset starts as a panel of switches. Each switch is one thing you would notice in a reply, and when it is on the narrator reads one plain sentence that says what to do. Any switch can carry your own wording in place of the standard sentence, and you can add patches of your own beside them." },
          { p: "Rules about how people act and talk are read near the end, in one place with the conditions of whoever is in the scene. Where the two differ, a person's own condition wins. A patch of your own goes there too when you set it to be read *With the rules for the people here*." },
          { h: "A list of panels" },
          { p: "A preset is shown as one list, top to bottom in the order the narrator reads. Every part of it is a panel: it has a switch, opens to show what is inside, and can be moved by dragging its handle or with its arrows. So one preset can hold several ways of writing, and you switch on the ones you want. The parts marked *Cerberus* are the app's own. They stay where they are and open to say what they are." },
          { p: "Where a panel stands matters. What is read later weighs more, and is paid for in full with every reply. *Standard order* puts every panel back where it was." },
          { h: "Taking the panel out" },
          { p: "*Take the panel out* removes the switches and leaves you working directly on what is sent: a list of entries with their text, their order and their place. Everything that was switched on becomes an entry, so the narrator is told the same as before until you change something." },
          { h: "SillyTavern presets" },
          { p: "*Open a preset file* also takes a SillyTavern chat preset and shows what of it can come over. Not all of it can: a preset from there also gives the AI its job and decides the order of the prompt, and here those are the app's." },
          { h: "Deeper still" },
          { p: "Two more parts of Settings go further. *The AI's own switches* lists every setting each AI service accepts, for each job, with a way to restore the defaults. *The prompts Cerberus runs on* lets you rewrite the instructions for every job, the narrator's included. It can break the app, it says so before you begin, and *Restore all defaults* puts everything back." },
          { where: "*Settings*, under *Presets*, *The AI's own switches* and *The prompts Cerberus runs on*. A world chooses its preset on *About this world*." },
        ],
      },
      {
        id: "lorebooks",
        title: "Lorebooks",
        line: "What was written about a world before any story began.",
        needs: "lorebooks",
        body: [
          { p: "A lorebook holds what was written about a world before any story began: its places, its past, its customs, how its magic or its machines work. A book is a list of entries, and the narrator is told an entry only when it matters, so a world can hold far more than fits in one prompt." },
          {
            list: [
              "*With every reply.* The entry is always told.",
              "*By keyword.* The entry is told when one of its words comes up in what was just said.",
              "*By meaning.* With search by meaning switched on, the entry is told when what was said means nearly the same, with no word in common.",
            ],
          },
          { h: "The page" },
          { p: "A world's *Lorebooks* page has three panels: the books, the entries of the book you picked, and the entry you picked. The books are in folders by where they are in use: the whole world, one story, or one person, in which case the book is told while they are in the scene. A book in use for nothing is on the shelf, and nothing in it is told. There is no Save button: an entry is written a moment after you stop typing." },
          { p: "*Try a line* shows which entries a sentence would bring in, and why, without playing anything." },
          { h: "Books for one story" },
          { p: "The form for a new story lists the world's books. The ones you tick are on whenever that story is played, from its first reply, and *Bring in a lorebook* there takes a file and ticks it. *Lorebooks*, beside a story in the list, changes this later. A book in use for the whole world is on in every story and needs no tick." },
          { h: "Who knows it" },
          { p: "An entry can say who knows it: anyone, only the people you tick, or nobody in the story. For nobody, the narrator is told that the entry is there to shape what happens and that no one may say it. An entry can also be kept to the replies in which someone is, or is not, in the scene." },
          { h: "Lore and memory" },
          { p: "A book says how things were. Memory says what has happened since. Lore is told ahead of memory, and the narrator is told that where the two differ the story is right. Under an entry, *What memory says* lists the notes from your stories that mention its keywords, so a book that has fallen behind can be seen and changed." },
          { h: "SillyTavern lorebooks" },
          { p: "*Bring in a file* takes a lorebook file, or a character card that carries a book. Every entry comes in, and what Cerberus does differently is listed as it does. The main difference: Cerberus never rewrites the story so far, so an entry that was placed inside the chat is told with the notes for the reply. Nothing is dropped, and *Save as a file* writes the book back out as SillyTavern can read it." },
          { where: "A world's *Lorebooks* page." },
          { young: STAND_IN },
        ],
      },
      {
        id: "sibyl",
        title: "Sibyl",
        line: "Ask for something to be made, see it first, and keep what you like.",
        needs: "lorebooks",
        body: [
          { p: "Sibyl makes things in a world for you. Tell her what you want in your own words: a [[lorebooks|lorebook]] about a guild, a rewrite of a dull entry, a read through everything to find where two entries disagree, a harbour town's worth of people and places, or someone out of a story you played. She changes the app's settings too: say that the replies are too long, or that you want another theme." },
          { p: "What she suggests comes as cards, each with its whole text. Nothing is in your world until you press *Keep*. Before that you can *Change* a card by hand, *Pass over* it, or write back to her and ask for it differently. A change to something you already have shows how it reads before and after, and something to be deleted is never part of *Keep all*." },
          { p: "*Undo* takes back what you kept in one go, and brings back what was deleted. A person or place she made goes to the deleted ones on its page, since a story may have met them by then. If you changed it yourself since, you are asked first." },
          { p: "Most settings hold for every world, and the card says so. What she can't change she shows you the way to. She never sees or touches AI keys and connections, the phone link or updates." },
          { p: "She can look up what your own pages show you, and nothing the world keeps from you. Your private notes are not sent to her, and she can't touch anyone's picture, phases, secrets or sheet. She is asked only when you write to her, and she has no part in the story." },
          { where: "A world's *Sibyl* page, or *Have Sibyl write some* on its *Lorebooks* page. Which AI she is: *Settings*, *Sibyl*." },
          { young: STAND_IN },
        ],
      },
      {
        id: "cards",
        title: "SillyTavern characters",
        line: "A character card becomes a person in a world.",
        needs: "cards",
        body: [
          { p: "On a world's *Characters* page, *Bring in a character* takes a card, or a file Cerberus made of somebody: the PNG picture SillyTavern exports, or a JSON file. It opens the ordinary person form already filled in, with a few lines above it that say what came from where. Nothing is saved until you press Save, so a card can be looked at and dropped." },
          { p: "A card keeps everything about a character in one description. Here that goes under what the narrator should know, and the card's example talk becomes a few lines in their voice. How they look, what they want and what they will not do are left for you to fill in." },
          { p: "A card's first message, its scenario and its maker's notes go into your own notes, which no AI reads. To open a story with the first message, bring the card in as a story intro too. A card's own instructions for the AI are not brought in at all." },
          { p: "A card that carries a lorebook brings it along: once the person is saved, the book comes in as a book of its own, in use for that person." },
          { where: "A world's *Characters* page." },
        ],
      },
      {
        id: "intros",
        title: "Story intros",
        line: "A ready-written beginning that a story opens with.",
        body: [
          { p: "Under a world's stories, *Bring in intros* takes a SillyTavern character card, with its first message and every other one on it, or a plain text file as one intro. *Write an intro* makes one by hand. The world keeps them all, to use as often as you like." },
          { p: "The form for a new story lists them. *Word for word* opens the story with exactly those words and the name of whoever you play filled in, and no narrator is asked for anything. The other intros from the same card come along as versions, to switch between until you write your first line. *The narrator writes from it* has the narrator tell the same beginning in its own words." },
          { p: "If the card's character lives in the world, they are ticked as being there, and the lines the intro gives them are theirs. Deleting an intro changes no story that opened with it." },
          { where: "A world's *Stories* page, and the form for a new story." },
        ],
      },
      {
        id: "chats",
        title: "A SillyTavern chat, carried on here",
        line: "A chat's own file becomes a story, to carry on where it stopped.",
        body: [
          { p: "A chat begun in SillyTavern can be carried on in Cerberus. *Bring in a SillyTavern chat*, under a world's stories, takes the chat's own file: the .jsonl file that SillyTavern's list of chat files exports. Its plain text export cannot be brought in, because it no longer says who wrote what." },
          { p: "Before anything comes in, Cerberus says what the file holds: how many replies and how many lines of yours, who is named in it, and what will be left out. You say what a chat's file cannot: a title, who you play, and where and when the story stands now." },
          {
            list: [
              "Every reply and every line of yours comes in, in order, and *Undo* takes them back one at a time.",
              "Every version SillyTavern kept of a reply is a version here.",
              "Everyone the chat names over a reply becomes a person of the world, with a name and nothing else, unless someone of that name is already there.",
              "What a reader never saw is left out: a model's thinking, tracker blocks, SillyTavern's own comments. Lines hidden from its AI are left out too, unless you tick to bring them in: people often hide the older part of a long chat to save room.",
              "A chat that stops on a line of yours puts that line on the line you write on, ready to send.",
            ],
          },
          { h: "Memory, only when you ask" },
          { p: "No AI is asked anything to bring a chat in, so nothing in the old lines is in memory yet. The list of stories says how much of such a story has not been read. *Read them into memory* first says how many AI requests that will be, and only then starts. They go one at a time in the background. You can play on meanwhile and stop it at any point, and what was read by then stays read." },
          { p: "The SillyTavern file is only read, never changed. From a phone it comes through Cloudflare's tunnel, which takes up to 100 MB in one go." },
          { where: "A world's *Stories* page, under the list of stories." },
          { young: "This has been tried with a scripted stand-in and made-up chats only, some of them written by SillyTavern itself. Nobody's own chat has been brought in yet, and no real AI has read one into memory." },
        ],
      },
      {
        id: "rulebook",
        title: "The rule book",
        line: "The 2024 tabletop rules anyone may use. Off unless a world turns it on.",
        body: [
          { p: "Cerberus carries the System Reference Document 5.2.1, the 2024 tabletop rules that anyone may use: every class, spell, creature, magic item and rule. *Rule book* in the index opens it to read and search." },
          { p: "No world plays by it unless you turn that on. A world's own *Rule book* page has the switch, and it starts off. Turned on, the app keeps a sheet for each person and rolls ability checks and saving throws by the book. *Roll* under the line you write on opens a screen that is already filled in from the story and from the line you have begun: press *Roll* on it, change anything, or pick another. The result goes into the story, and the narrator has to write from it. When something uncertain is attempted, the narrator stops there by itself, the app rolls at once, and the story goes on from how it came out. That can't be skipped, except in a fight." },
          { p: "The switch has a third position, *Full*, which adds Hit Points: a sheet also says how many someone has and their Armor Class, *Hit Points* under the line deals damage and healing by the book, and *Attack* rolls against Armor Class and, on a hit, the damage. The narrator is told who is hurt, down or dead in words, never as a number, and the person you play is not killed by a die unless you tick that the dice may. *Fight* rolls Initiative for everyone in it and keeps the order, the rounds and whose turn it is. In the story, outside a fight, you need no button for magic or healing: say that you or a companion casts, lays on hands, gives first aid or drinks a potion, and the app does it at once, takes the spell slot, counts what is healed, and the story goes on from how it came out. When it can't be done, a line says why. Harm works the same way: a fall, a trap or a falling roof in the story is dealt at once with the book's own dice, with a saving throw where there is a way out of it. And whoever lies dying makes a Death Saving Throw each time you go on, after you have had one line to help them in. Rests too: say that you stop for an hour or lie down for the night, and everyone is given what that rest brings them, Hit Point Dice are spent for you, and the clock moves on. Nobody finishes two Long Rests within 16 hours, and one that a fight breaks gives less or nothing. *Cast* casts a spell from someone's sheet yourself: the app spends the spell slot, rolls the spell attack or each target's saving throw, deals the damage or the healing, and keeps track of who is concentrating on what. *Rest* takes a Short Rest or a Long Rest: a Short Rest spends the Hit Point Dice you say and heals by them, a Long Rest brings back Hit Points, Hit Point Dice and spell slots, and neither is taken while a fight is on. A Long Rest also takes one level of Exhaustion off whoever has it: an *Exhaustion 3* card reads *Exhaustion 2* after it, a card at level 1 is taken off them, and *Undo* gives the level back. The screen says so under each of them before you press, with a tick for Exhaustion that comes of hunger or thirst, which no rest takes off. From level 10 a Ranger loses a level on a Short Rest as well. Exhaustion slows, too: in a fight their Speed is 5 feet less for each level, and the fight's screen says so beside what is left of their turn. A condition card of the rule book's on somebody in a fight, such as *Poisoned* or *Exhaustion 2*, is named on their fighter on the fight's screen, after what the fight itself left on them; point at it and it says that it lasts until it is ended." },
          { p: "A character's class is given on their own page: *Characters*, the person, *Give them a class*. That opens pages that make the character one question at a time: race, class and level, background, ability scores, skills, the class's own choices such as a Fighting Style, a subclass from level 3, spells and equipment. Every option says what it does before you choose it, and a button under it opens the rule book's own words. The list of pages shows what is still open, you can go back to any of them, and closing them loses nothing while Cerberus is open. The last page saves the character. Only the class's own spells are offered, of a level they have spell slots for. A Wizard chooses the spells of their spellbook first and prepares spells from it; a Ritual in the book is cast straight from it, and from level 5 one prepared spell can be swapped for another of the book after a Short Rest, under *Features*. Once a sheet is saved, the spells chosen for the class change only when the rule book lets them: a Cleric, a Druid and a Wizard change the spells they have prepared after a Long Rest, a Paladin and a Ranger replace one after a Long Rest, and a Bard, a Sorcerer and a Warlock replace one when they gain a level. A cantrip is replaced one at a time with a new level, a Wizard's after a Long Rest. The sheet says which it is, and *Take off* waits until then; a place that is still open is filled at any time. The class's other choices are held the same way: a Fighter's Fighting Style, a Metamagic option, an Eldritch Invocation and an arcanum spell are replaced one at a time when they gain a level, a form of Wild Shape after a Long Rest, Hunter's Prey after a Short or a Long Rest, and a choice the rule book gives no way to change, such as a Divine Order, stays. The questions of a new level say under each what can change, and between levels the same questions are on the sheet under *Choices of the class*: a place that is still open is filled there at any time, and a choice a rest lets change is changed there once the rest is finished. A Warlock's pacts are asked there too: Pact of the Blade asks which Melee weapon is the pact weapon and what damage it deals, writes its attack with Charisma where that is the better score, and lets both change at any time; Pact of the Tome asks for the three cantrips and two level 1 rituals of the Book of Shadows, which are always prepared and can be chosen again after a Short or a Long Rest. From level 5 *Eldritch Smite* is a tick beside an attack with the pact weapon while a Pact Magic slot is left: on a hit the app rolls its dice, spends the slot and holds it to once a turn, and Repelling Blast drives back whoever its cantrip hits. An invocation such as *Armor of Shadows* casts its spell on the Warlock and on nobody else, for no spell slot, and *One with Shadows* waits until they stand out of bright light. *Fill it in quickly instead*, on the sheet, takes the book's suggestions in one press. A class with Weapon Mastery has *Choose weapons* on the sheet: a list of the weapons with the damage of each, how many hands it takes, whether it is Light, and what its mastery does. The loose numbers stay under *Change the numbers by hand*. There, *Choose spells* opens every spell of the rule book as a list by spell level, each with what it does. One too high for them is shown and cannot be chosen." },
          { p: "While you play, *Features* under the line you write on holds what the class lets them use: a Barbarian's Rage, a Fighter's Second Wind, a Cleric's Channel Divinity and the like, each with what is left of it. The app counts every use, a rest brings back what the book says it brings back, and *Undo* takes a use back. What waits for something, such as a Reaction to a hit, what comes with rolling Initiative or what the end of a Short Rest brings, is greyed until that has happened, and says so. What a class adds to a hit, such as a Rogue's Sneak Attack, is a tick on *Attack*, and the app holds a tick to the rules: what is once a turn is once a turn in a fight, Sneak Attack wants a Finesse or a Ranged weapon and, in a fight, Advantage or an ally beside the target, and goes with the first hit that has them by itself, and a Barbarian's Reckless Attack gives Advantage to them and to whoever strikes at them until their next turn. Great Weapon Fighting and a Soldier's Savage Attacker change the weapon's dice by themselves. A Rage lasts as the book has it: in a fight, a turn in which they attack an enemy keeps it up, a turn in which they do not takes their Bonus Action for it, and with that spent it ends. It also ends when they are knocked out, and no spell is cast in it. What a feature leaves on its target in a fight the app keeps and ends by itself: a Monk's Stunning Strike leaves its target Stunned until the Monk's next turn begins, the poison of a Rogue's Cunning Strike lasts until the saving throw the app rolls as each of the target's turns ends succeeds, and a Paladin's hands take Poisoned off. Spells are kept the same way: Hold Person leaves its target Paralyzed until the saving throw at the end of one of their turns succeeds or the spell is let go, Bless adds its d4 to attack rolls and saving throws, Shield and Shield of Faith raise Armor Class, and each spell is for as many creatures as its words say. When an enemy's attack lands on someone who can answer it with a Reaction, the fight waits and offers it: Shield, a Rogue's Uncanny Dodge, a Monk's Deflect Attacks, a Bard's Cutting Words, a Ranger's Superior Hunter's Defense, each with what it would do, beside *Take the hit*. The same attack roll is then judged again, so Shield can turn the very hit it answers into a miss. When a roll of their own fails and something can still mend it, the app offers that before anything else happens: the Bardic Inspiration die a Bard gave them, a Fighter's Tactical Mind or Indomitable, beside *Let it stand*. The roll is made again with the die added, and the narrator, or the next enemy in a fight, waits for your choice. The spells a new character casts most are played by the app too. Magic Missile's darts strike with no roll, Scorching Ray rolls for each ray and Eldritch Blast for each beam, and on *Cast* you share them out among those you tick. A Hex or a Hunter's Mark is cast on one creature, and from then on the app adds its damage to every hit against that creature by itself; once that creature is down, casting it again only moves it. Guidance asks which skill it is for and adds its d4 to those checks, Resistance asks which damage type and takes its d4 off, and Heroism and False Life give their Temporary Hit Points. True Strike is a tick on *Attack*, and Shillelagh and Divine Favor change the attacks of a fight once they are cast. A Sorcerer's Metamagic is on *Cast* as well, a tick for each option they chose: the app spends the Sorcery Points and does what the option says to the spell. A quickened spell takes the Bonus Action, a twinned one reaches one creature more, Careful Spell asks whom it keeps safe, Heightened Spell whose saving throw is harder and Transmuted Spell which damage type it becomes, Empowered Spell rolls the low damage dice again, and Seeking Spell is offered when a spell's attack roll misses. A Druid's Wild Shape is played with the Beast's own numbers. The forms they know are chosen on their sheet, and until one is chosen they know the Rat, the Riding Horse, the Spider and the Wolf. Under *Features*, choose the Beast and press *Use Wild Shape*: for as long as the form lasts, *Attack* offers the Beast's attacks in place of their own, and rolls, Armor Class and Speed go by the Beast's body, while their Hit Points stay their own. No spell is cast in the form, and *Cast* says so. The form ends after half their level in hours, at 0 Hit Points, or with *Leave the Beast's form*. A sheet also keeps the armour and Shield they wear: under *Work Armor Class out from what they wear* you choose them, read what they cost, and press *Use Armor Class*. From then on the app counts it by itself: Disadvantage on Dexterity (Stealth) checks in armour whose line says so, Disadvantage on every roll made with Strength or Dexterity and no spells in armour they lack training with, 10 feet less Speed in armour too heavy for their Strength, and no Rage in Heavy armor. All twelve classes are played this way from level 1 to level 20, each with the one subclass the rule book prints for it." },
          { p: "People carry things. *Belongings* under the line lists what someone has and their coins, and changes it; beside a person under *Characters* the same list is written by hand. The narrator is told what they carry. When it writes that something changed hands, you are asked, and nothing moves until you say yes." },
          { p: "A weapon is held to what the rule book asks of whoever holds it. A Heavy weapon in hands too weak for it is rolled with Disadvantage. Nothing that takes two hands is used with a Shield on, and nothing is loaded: the Shield comes off on the sheet. Each shot takes an arrow, a bolt, a bullet or a needle from what they carry, and with none left there is no shot. After a fight, *Belongings* offers to gather half of what was shot; the rest is lost." },
          { p: "The narrator decides when it comes to blows. Then the story goes to a screen of its own for the fight: press a move, such as *Attack* or *Cast*, and press whom it is for. The enemies play their own turns, and so does everyone who fights beside you: each does what would help most just then, such as getting out of a grip, healing somebody before the next blow brings them down or finishing off whoever is nearly down, and one line says why. On a map they mind where they stand: whoever fights from afar keeps their distance, whoever is badly hurt falls back, and a blast goes where it catches enemies and not you. They draw enemies off a friend who is badly hurt, and they do not leave you in a fight. Told whom to go for, they go for them, unless something matters more. *Take over*, or pressing a move of theirs, makes that turn yours to choose, *Let them decide* gives it back, and *Take it back* undoes what they did and leaves the turn to you. On the world's *Rule book* page you can have every turn of theirs wait for you instead. There is a tick there as well to let an AI pick for them when two moves are about as good as each other, going by who they are; it is off as it starts, since it is one more request each time. The enemies think as well, each after its own nature: a beast holds on to its prey and runs when it is badly hurt, the dead just keep coming, a mage picks a target, and bandits run once they are losing. A tick on the same page has them simply strike back instead. Above the buttons is what is left of the turn: the action, the Bonus Action, how far you can still move, the Reaction. A Reaction is never cast on your own turn like a Bonus Action: when something sets one off, such as a hit for *Shield*, being hurt for *Hellish Rebuke* or an enemy's spell for *Counterspell*, the fight stops there and offers it, and says what it would do. The app refuses what the rules do not give, so a class with one attack has one. Weapon masteries happen by themselves. For anything without a button, type it in the box at the bottom, such as getting behind a cart or helping someone who is down: the narrator answers in short, the dice are rolled when the rules ask for it, and it counts. *Say it to your team instead* calls the line to them, and they answer in one. *Take it back* undoes your last move. When it is over, a few sentences in the story say how it went, and the narrator goes on from those. Every roll is kept under *Blow by blow*. *Fight* under the line you write on begins one yourself." },
          { p: "Guarding yourself is the Dodge action: tell the narrator in the box that you guard yourself, and it takes your action. Until your next turn begins, an attack roll against you by anyone you can see has Disadvantage, and your Dexterity saving throws have Advantage. Your card says *guards themselves* for as long. Against an attacker you cannot see, such as one who is Invisible or hidden, there is no Disadvantage, and while you are Incapacitated or your Speed is 0 you have neither: the roll says why your guard did not count." },
          { p: "A fight begins on a map drawn from the story's own words, whether you begin it or the narrator does. Pick another under *Where it is fought* as you begin it, or with *Change the map* at any time: one of six ready ones, or one of your own. Pick *No map* there to go without, and the world's next fights go without too, until you put one on a map again. Press a lit square and the map shows the way, what it costs and who could strike as you leave; the button under it walks there. Press an enemy and it says how far they are and what covers them. The app then measures every step, blow, shot and spell, and the enemies walk by the same rules. Drag the map with a finger or the mouse, and make it larger with two fingers or the wheel. On a phone, what has happened is a page of its own to the right of the map: swipe left to bring it in, from the right edge of the map or anywhere under it, or press *What has happened*. Swipe right to go back to the map." },
          { p: "On a map a spell with an area is laid on the ground. Pick the spell and its area shows, with everybody it would catch: press where it should go or slide it there with a finger or the mouse, and the button casts it. What stays, such as webs or grease, lies on its squares with its name, and whoever walks or is pushed onto them is in it. The *Leave* buttons are not needed there: walk out. The spikes of a *Spike Growth* deal their 2d4 Piercing damage for every square of them somebody steps onto, one square at a time: the way under the map says how many times before you walk it, a way to a square outside them goes round where your feet allow it, and *Take it back* takes the whole walk with what it dealt. An enemy takes no way through them that could bring them down." },
          { p: "*Maps of this world* on the world's *Rule book* page is where you draw your own. Pick wall, tree, low cover, rough ground or water and draw with the mouse or a finger, say where each side begins, and save. You can start from a ready map or from a few words. A map the app drew from the story can be kept too, under *Change the map*. Water is drawn as waves: it is slow to cross, and a Fire Elemental that wades in takes 1d6 Cold damage for every square." },
          { p: "When you bring in opponents from the rule book, a few leave something to you. A Half-Dragon's claw, breath and Resistance go by the dragon it is kin to, and a Swarm of Insects climbs or flies: pick it beside the count, or leave it and the app goes by what the story says of them." },
          { p: "In a fight someone stands with you or against you, and can change sides while it is on. Before it begins, whoever the app knows nothing of is left out: tick them and say whose side they are on. *Play their turn* has them make every attack their class has, cast a spell where one does more, or heal a friend who is dying." },
          { p: "A familiar is played by the app as well. *Find Familiar* asks which form it takes when it is cast: one of the forms the rule book names, or any other Beast of Challenge Rating 0. The familiar comes into the scene as someone of its own with that form's numbers. It is on your side, comes into a fight with whoever it serves and has a turn of its own there, which the app plays, and it never attacks. A caster has one: cast again, the spell gives it a new form, or brings it back whole. At 0 Hit Points it is gone until the spell is cast again. A Warlock with Pact of the Chain casts it as a Magic action with no spell slot, and can choose an Imp, a Pseudodragon, a Quasit, a Skeleton, a Sphinx of Wonder, a Sprite or a Venomous Snake. Theirs is the one familiar that attacks: in the Warlock's turn in a fight its attacks are listed after their own, and one of them takes the place of one of the Warlock's attacks and uses the familiar's Reaction. With Investment of the Chain Master, a familiar called since the invocation was chosen can attack for the Warlock's Bonus Action (the tick *Quick Attack*), deal Necrotic or Radiant damage in place of Bludgeoning, Piercing or Slashing (a tick with the type to choose), and when an enemy hits it the Warlock is offered their Reaction to give it Resistance against that damage. From level 9 a Warlock with *Lifedrinker* has two ticks beside an attack with their pact weapon: one adds 1d6 Necrotic, Psychic or Radiant damage once a turn, and the other spends one of their Hit Point Dice on the same hit to heal them. With *Gift of the Protectors*, names are written on a page of their Book of Shadows under *Features*, as many as their Charisma modifier, each with the action of whoever writes it. The blow that would bring someone on the page to 0 Hit Points leaves them at 1 instead, once until the Warlock finishes a Long Rest. A Druid's *Wild Companion* under *Features* calls one for a use of Wild Shape or a spell slot, and that one is gone when they finish a Long Rest." },
          { p: "What a class keeps off someone, the app keeps off them. A Berserker of level 6 cannot be Charmed or Frightened while they rage, and entering the Rage ends either one on them. A Land Druid of level 10 cannot be Poisoned. A Paladin of level 10 cannot be Frightened, and one with the Oath of Devotion cannot be Charmed, for as long as their aura is up: it is out while they are Incapacitated or at 0 Hit Points. Such a card is refused when you give it by hand, with the reason. A spell or a feature that would leave the condition on them in a fight leaves nothing, and the line says why. A card they carry all the same counts for no roll and the narrator is not told it, until what keeps it off is over. A Monk of level 10 ends Charmed, Frightened or Poisoned on themself as each of their turns ends in a fight, one a turn and in that order; under *Features* they choose which before the turn is ended." },
          { p: "What a class lets somebody do to another reaches as far as the book says. On a fight's map *Features* offers only those who are near enough, and names the ones who are not: a Paladin lays hands on whoever stands beside them, a Bard's inspiration carries 60 feet, and a Cleric's Divine Spark goes 30 feet to somebody they can see. A Dragonborn's breath and a Druid's Land's Aid fill their own shape, and the app puts it where it catches everyone you tick, whoever else stands there. With no map the distance is yours to judge, as before." },
          { p: "A Paladin's aura is for their allies too. In a fight on a map the app sees who stands in it, within 10 feet (30 from level 18) and with nothing solid in between, and it goes by where everyone stands at that moment. Elsewhere you say who stands in it: under the Paladin's *Features*, *Aura of Protection: who stands in it* lists everyone else in the scene. Tick those who are near enough and press Use. It takes no action and can be said at any time. For as long as they stand there the app adds the Paladin's Charisma modifier, at least 1, to every saving throw it rolls for each of them, a Death Saving Throw among them, and the roll says whose aura it was. From level 10 their fear does not count while they stand there, and with the Oath of Devotion from level 7 neither does a charm: no roll leans on it, the narrator is not told it, and a spell leaves none on them. What you said stands until you say it anew, press *Aura of Protection: nobody stands in it*, or the scene ends. The aura is out while the Paladin is Incapacitated or at 0 Hit Points, and in a fight nobody on the other side can be ticked." },
          { p: "A Barbarian's Brutal Strike, from level 9, has its effects as ticks of their own beside the attack, under *Brutal Strike*: tick the strike and one effect with it, or two different ones from level 17. On a hit the app carries the effect out. A *Forceful Blow* pushes the target 15 feet back, so they stand beside nobody; tick *Follow the Forceful Blow* as well and the Barbarian goes after them and stands beside them again, with no Opportunity Attack from anyone they leave. A *Hamstring Blow* takes 15 feet off the target's Speed until the Barbarian's next turn begins, and only the newest one on someone counts. From level 13, a *Staggering Blow* has the target's next saving throw rolled with Disadvantage, the one the blow itself brings if there is one, and they make no Opportunity Attack until the Barbarian's next turn begins; a *Sundering Blow* adds 5 to the next attack roll somebody else makes against them before then. Nothing is done on a miss, or to someone the blow brought down. Outside a fight the line tells what happened and nothing is kept, since there are no turns for it to end with. From level 7 a Barbarian who enters a Rage in a fight has half their Speed added to how far they can move that turn (Instinctive Pounce)." },
          { p: "A Bard's *Countercharm*, from level 7, is offered by the app the moment it applies. When a saving throw against something that would leave someone Charmed or Frightened fails, the Bard's own or anybody else's in the scene, the choice that follows a failed roll gains *Countercharm: roll it again with Advantage*, with whose Reaction it takes. Press it and the same saving throw is made again with two dice, the higher counting, and all that hung on it follows the new roll; with Disadvantage on the roll the two cancel and one die is thrown. The narrator waits for the choice, and in a fight so does the next turn. It is not offered while the Bard is down, can take no action or has spent their Reaction, which comes back as their own turn begins, nor to a Bard whom that same failure has just left unable to act. The app has no map: take it only for someone within 30 feet of the Bard, and press *Let it stand* otherwise." },
          { p: "Three features that used to end in a card given by hand now keep it themselves in a fight. A Berserker's *Intimidating Presence* leaves each one who failed Frightened for a minute: as each of their turns ends the app rolls the saving throw again and takes the fright off on a success. A Paladin's *Abjure Foes* leaves the fright until the first damage, and the blow that deals it ends it. A Ranger's *Nature's Veil* leaves them Invisible through the end of their next turn. Outside a fight there are no turns to count, the line says so, and the card is still yours to give. Someone Abjure Foes frightened is also held to one of three things on their turn: a move, an action or a Bonus Action. The fight's screen says so beside what the turn has left, and once one of the three is had it shows the other two as used; the app refuses them and says why. All the attacks of one Attack action are one action, Action Surge gives no second one, and a Reaction is still theirs. Getting up from the ground counts as the move. An enemy's turn is played the same way. It ends with the fright, at the first damage." },
          { p: "Some spells are cast once and go on striking. *Produce Flame* and *Flame Blade* put a fire in your hand, for your Bonus Action, and nothing is rolled yet: press *Cast* again and the same spell is there to hurl or strike with, for your action, as often as you like while it lasts. *Spiritual Weapon* strikes again for a Bonus Action on each of your later turns, and *Call Lightning* comes down again for an action, none of them for another slot. Under *Cast* there is also a button to end a spell before its time, which costs nothing." },
          { p: "Two spells of level 3 are kept whole in a fight. Someone *Slow* has taken hold of moves half as far, has 2 less Armor Class and 2 less on Dexterity saving throws, and takes no Reactions. On their turn they have an action or a Bonus Action, not both, and one attack where an Attack action would hold more: the fight's screen says so beside what the turn has left, shows the Bonus Action as used once the action is taken, and the app refuses the rest and says why. When they cast a spell that needs gestures the app rolls a d100, and on 25 or lower the spell fails: the action and the spell slot are spent all the same, and a spell they were concentrating on is let go of where the new one would have been held. A Sorcerer's Subtle Spell needs no gestures and is not rolled for. The saving throw as each of their turns ends takes all of it off at once. Someone *Haste* is cast on has 2 more Armor Class, Advantage on Dexterity saving throws, twice their Speed and one action more: for one attack, or for running or slipping away when you tell the narrator so and their own action is gone. When the spell ends while the fight is on, they are Incapacitated and cannot move until the end of their next turn." },
          { p: "A spell that lasts ten minutes or longer is kept outside a fight as well, and past the end of one. *Mage Armor* gives whoever wears no armor an Armor Class of 13 and their Dexterity modifier for eight hours, and *Barkskin* an Armor Class of 17 to whoever has less, for an hour: you change nothing on the sheet, every attack rolls against the new number, and the Attack screen says it before you roll. *Longstrider* adds its 10 feet for an hour and *Shield of Faith* its 2 for ten minutes while it is held. Cast before a fight, each shows on the fighter's card in it. The app ends them by itself: with a rest as long as the time they had left (a Short Rest is an hour, a Long Rest eight), by the story's clock where your scenes tell the hour, and where they do not, a spell of an hour or less ends with its scene. With armor on the sheet Mage Armor counts for nothing." },
          { p: "Hiding and charming are kept the same way. *Invisibility* hides whoever it is cast on for as long as it is held, up to an hour: attacks on them roll with Disadvantage, theirs with Advantage, and nobody gets an Opportunity Attack as they leave. The moment they attack, cast a spell or deal damage it is over for them, after that roll, and the line says so; when the last one hidden has shown themselves, the caster holds the spell no longer. *Greater Invisibility* is not ended by anything they do, and lasts a minute of a fight. *Charm Person*, *Charm Monster* and *Animal Friendship* leave their charm on whoever fails the saving throw, for an hour or a day. Damage from the caster ends it, and so does damage from anyone on the caster's side of a fight; with no fight on, only the caster's own. Cast on someone your side is already fighting, they roll the saving throw with Advantage. While a charm lasts, the app refuses the charmed one's attacks on whoever charmed them, and any spell or feature of theirs that would harm that one, and says why; on a turn the app plays for them they strike at somebody else, or at nobody. A charm you give by hand names nobody who did it, and is yours to hold to." },
          { p: "*Sanctuary* wards whoever it is cast on for a minute of a fight, and the app keeps it. Whoever aims an attack, or a spell that does damage, at them makes a Wisdom saving throw first, against the caster's spell save DC: the app rolls it before anything else. When it succeeds, the attack goes on as usual and its line says so. When it fails there is no attack roll: nothing is done to the warded one, the attack or the spell is spent, and the fight's screen says it can still go to somebody else. Pressed at somebody else next, it is the same attack or the same casting, and takes nothing more of the turn and no second spell slot. At the warded one again it is a new one, with a new saving throw. An Opportunity Attack that is turned is lost. A spell that fills an area (a Cone, a Sphere, a wall) reaches the warded one all the same, and so does a spell that does no damage. The ward ends the moment the warded one attacks, casts a spell or deals damage, and the line says so. Enemies the app plays do the same: turned, they strike at somebody else, if anyone is there." },
          { p: "*Mirror Image* leaves three duplicates around its caster for a minute of a fight, and their card counts them. When an attack roll hits them, the app throws a d6 for each duplicate that is left, before anything else of the hit. On a 3 or higher on any of them a duplicate is hit instead and is destroyed: nothing is done to the caster, and the line says so. When every d6 is lower, the hit is their own and is answered like any hit. The third duplicate destroyed ends the spell. Only an attack roll meets the duplicates: a saving throw, an area and a dart that cannot miss go past them. They do nothing against an attacker who is Blinded or who has Blindsight or Truesight; a sheet filled from a stat block has that ticked when the stat block's Senses name one, and the sheet's form has the tick for anyone else." },
          { p: "*Command* is cast with its word: the fight's screen and *Cast* ask for one of the book's five, Approach, Drop, Flee, Grovel or Halt, beside the spell slot, and with a higher slot every target hears the same one. Whoever fails the Wisdom saving throw has the word on them, and their card says so (\"told to flee next turn\"). Their next turn is held to it: nothing else fits in it but a Reaction, and the app does what the word says before the turn passes. For Halt and Drop a line says it. For Grovel they are Prone, and getting up on the turn after takes half their Speed. For Flee they run with the Dash action, out of everyone's reach; for Approach they walk up to whoever commanded them. Whoever they move away from may make an Opportunity Attack. When it is an enemy who runs from you, their turn waits: the screen offers *Strike at them as they run* beside *End turn*. When your own character was commanded, the turn has only *End turn*, and pressing it makes the move; an enemy beside them strikes as they go. Someone who is down when the turn comes follows nothing." },
          { p: "A move the word asks for goes through what lies on its way. Told to flee, they are out of every spell's area their feet take them out of, the nearest edge first, and the spikes of a Spike Growth hurt for every 5 feet of the way; without the feet for it they stay, hurt for what they travelled. Told to approach, they go into what you stand in or have about you: an enemy you command to come walks into your Spirit Guardians and makes their saving throw, once that turn, and one who comes to you across the spikes takes them three times. It is no choice of theirs, and the same goes for your own side when an enemy commands it: the blow at your back lands first, and then the way is walked." },
          { p: "*Ray of Enfeeblement* is kept whole. Whoever fails its Constitution saving throw is enfeebled for a minute of a fight, for as long as the caster holds the spell, and their card says so (\"enfeebled, -1d8 damage\"). Every roll of theirs made with Strength has Disadvantage: a Strength check, a Strength saving throw, and an attack with a weapon swung with Strength or with their hands. A shot or a spell attack rolls as usual. A d8 comes off every damage roll of theirs, once for a blow, once for each roll a spell makes, once for a breath: the line says what the d8 was, and the damage can come to 0 and no lower. As each of their turns ends the app rolls the saving throw again, and a success ends it. Whoever succeeds at the first saving throw has Disadvantage on their next attack roll, until the caster's next turn begins." },
          { p: "Whoever *Entangle* or *Ensnaring Strike* holds can break free. In their own turn the fight's screen offers *Break free of Entangle* beside *Attack*: it takes their action, the app rolls Strength (Athletics) against the caster's spell save DC, and the line says whether they are free. Entangle is broken by whoever it holds and goes on for everyone else. With Ensnaring Strike somebody on their side can make the check for them (*Free ... of Ensnaring Strike*), a success ends the whole spell, and the vines do their d6 by themselves as each of the held one's turns begins, more with a higher spell slot. *Take it back* passes over that line. A saving throw that succeeds when Ensnaring Strike is cast ends it at once, and a Large creature makes that saving throw with Advantage." },
          { p: "*Entangle's plants* stay while the spell is held. Press everyone the plants come up around: each makes the Strength saving throw, and all of them stand in the plants afterwards, held or not, with \"in the plants\" on their cards. The plants ask no saving throw again. *Leave the plants* gets somebody out for 20 feet of movement, because every foot there costs 1 extra; whoever is held breaks free first, and the feet of the same turn then take them out. From inside nobody walks up to strike. A blow by hand at somebody in the plants takes whoever strikes it in for 10 feet, with no saving throw. When the caster's hold on Entangle ends the plants are gone." },
          { p: "Nobody whose Speed is 0 walks up to strike. Held by a spell or a grip, a blow by hand is for whoever is within their reach already, which the cards say; at anybody else the app refuses it and says who is within reach. A shot or a spell still reaches, and so does a weapon that strikes from farther off: untick *Within 5 feet of the target* under *Attack*. An enemy the app plays holds to the same: it strikes whoever is within reach, shoots or casts when nobody is, and otherwise spends its action straining to break free." },
          { p: "*Web* fills a place and stays there. In a fight nobody makes its saving throw when it is cast: press everyone the webs go up around, and their cards say \"in the webs\". As each of their turns begins there the app rolls the Dexterity saving throw by itself. Whoever fails is Restrained, and the fight's screen offers *Break free of Web* for their action, a Strength (Athletics) check against the caster's spell save DC. Free of the hold they stand in the webs still, and whoever stays makes the saving throw again as their next turn begins. *Leave the webs* gets them out for 20 feet of movement, because every foot in the webs costs 1 extra; with fewer feet left the button reads *Dash out of the webs* and takes their action as well. An enemy within their reach makes an Opportunity Attack as they go. From inside the webs nobody walks up to strike, and a move told to the narrator waits until they are out; a shot or a spell still reaches. An enemy the app plays gets out by itself when it is free and nobody stands within its reach. Outside a fight the saving throw is made at the casting, and nothing is kept." },
          { p: "*Grease* stays for a minute too. Everyone it is cast around makes its Dexterity saving throw as the grease appears, and whoever fails is Prone. In a fight they all stand in it afterwards, whatever the saving throw came to, and their cards say \"in the grease\". As each of their turns ends there the app rolls the saving throw again by itself, and a failure leaves them Prone until their next turn begins, when getting up takes half their Speed. *Leave the grease* gets them out for 10 feet of movement, because every foot in the grease costs 1 extra. From inside it nobody walks up to strike, and a move told to the narrator waits until they are out. An enemy the app plays gets up and gets out by itself when nobody stands within its reach. Grease needs no Concentration: it lasts its minute whatever else its caster casts." },
          { p: "*Walking in.* A blow by hand at somebody who stands in the webs takes whoever strikes it into them, unless they stand beside that person already. With a blow that reaches 5 feet the way in costs 10 feet of movement, because every foot in the webs costs 1 extra, and the app rolls the saving throw of whoever enters the webs at once. After a success the blow falls in the same press. After a failure they are Restrained there and the press ends: the blow is still theirs, so they can throw the die again with Heroic Inspiration, press *Break free of Web*, or strike all the same, with Disadvantage. *Take it back* undoes the way in and its saving throw together. With too few feet left the app says so and nothing happens. A weapon that reaches 10 feet, a shot or a spell reaches from outside, and anyone in the grease is struck from its edge, so nobody goes in for those. An enemy the app plays strikes somebody outside the webs first, and goes in only when everybody it fights stands in them." },
          { p: "*Moonbeam* is a beam the app keeps for as long as its caster holds the spell. Press everyone it comes down on: each makes the Constitution saving throw for its 2d10 Radiant damage, half on a success, and in a fight they all stand in the beam afterwards, with \"in the beam\" on their cards. As each of their turns ends there the app rolls the saving throw and the damage again, in one line, and nobody makes it twice in one turn. *Leave the beam* gets somebody out for 5 feet of movement: a foot costs a foot there. On a later turn its caster can move it. Under *Cast* the spell then says *Move it*: it takes a Magic action and no spell slot, and the beam is on whoever is pressed. Whoever it moves onto makes the saving throw, whoever it was on already and is pressed again makes none, and whoever is not pressed stands in it no more. Cast with a higher spell slot, every one of those rolls has a d10 more." },
          { p: "*Flaming Sphere* is a ball of fire on the map. Put it in a free square, beside whoever it is for: nobody makes a saving throw as it is made, and whoever ends a turn within 5 feet of it makes the Dexterity saving throw for its 2d6 Fire damage, you and your friends as well. On a later turn press *Cast* and the spell, and then the square it rolls to, up to 30 feet off: that takes a Bonus Action and no spell slot. Rolled into somebody's square it burns them at once and stops there. It rolls around walls and around everybody else, and it gives light for as long as it is held." },
          { p: "*Spirit Guardians* is an area that stays around its caster and goes where they go. In a fight nobody makes a saving throw as it is cast. Press everyone the spirits are on: they stand in the spirits, with \"in the spirits\" on their cards and half their Speed, and whoever is not pressed is spared. As each of their turns ends there the app rolls the Wisdom saving throw and the 3d8 Radiant damage in one line, half on a success. An enemy who walks up to strike the caster by hand goes in for 15 feet of movement and makes the saving throw at once, and an enemy the caster walks up to is in the spirits from then on and makes it before the blow lands. Nobody makes it twice in one turn, and the caster's own side never does. From inside, the caster and everyone else in the spirits can be struck by hand without getting out; *Leave the spirits* gets somebody out for 15 feet. Cast with a higher spell slot, the spirits deal a d8 more." },
          { p: "*Stinking Cloud* asks its saving throw only of whoever starts a turn in the cloud. In a fight nobody makes it as the spell is cast, and nobody makes it for walking in. Press everyone the cloud is on, friend or enemy: they stand in it, with \"in the cloud\" on their cards. As each of their turns begins there the app rolls the Constitution saving throw. Whoever fails is Poisoned until that turn ends and can take no action and no Bonus Action in it: the fight's screen greys out Attack and says why. Their move is theirs still, and *Leave the cloud* gets them out for 20 feet; they stay Poisoned until the turn is over all the same. Whoever succeeds has their whole turn, and makes the saving throw again next turn if they are still there. Somebody who walks in after an enemy to strike them by hand stands in the cloud from then on. The cloud lasts a minute, which is ten rounds: then it is gone for everybody at once, whenever they came into it." },
          { p: "A creature can have *Immunity to conditions*: a Skeleton and a Zombie cannot be Poisoned, an ooze cannot be knocked Prone or Grappled. A sheet filled from a stat block of the rule book has them, and the sheet's form has a tick box for each of the fifteen conditions under *Damage and conditions they shrug off*, for a creature of your own. A condition ticked there never takes hold of them. A spell still rolls its attack or its saving throw, deals its damage and leaves the condition out; a cloud or a web asks them no saving throw; Topple, a Grapple and a Shove to bring them down ask none either, and a monster's own grab does not hold them. Each line says why, as in \"Walter Brask cannot be Poisoned: Immunity.\" A card that names the condition is not given them. A sheet filled from a stat block before this was added has none until it is filled again or ticked." },
          { p: "*Fog Cloud*, the cloud of Stinking Cloud and the *Darkness* spell hide whoever stands in them: the book calls such a place Heavily Obscured. Nobody sees somebody who stands in one, and whoever stands in one sees nobody. Cast Fog Cloud or Darkness around whoever it is on, yourself too if you mean to stand in it; nobody makes a saving throw. The list beside a Darkness has *On something they pick up* as well: it is around its caster then, and goes along wherever they walk. Cards say \"in the fog\" or \"in the darkness\". From then on an attack roll has Disadvantage against a target its maker cannot see and Advantage against one who cannot see its maker. In fog both are usually so, and the roll is one die whatever else would lean it. Open *Dice* under the roll for each reason, as in \"Sarah cannot see Walter Brask in the fog: Disadvantage.\" Nobody makes an Opportunity Attack at somebody they cannot see leave, so walking out of the fog past an enemy costs no blow, and an enemy who cannot see an archer does not hinder their shot. Uncanny Dodge and Cutting Words are not offered against an attacker unseen. *Leave the fog* takes 20 feet of movement, and 20 more for each spell slot level above the first the fog was cast with; the darkness takes 15. Blindsight sees in all three. Truesight and a Warlock's Devil's Sight see in the Darkness and not in fog. A sheet has Blindsight as one of two features that change a roll, by how far it reaches: 10 feet is whoever stands beside them, 30 feet or more the whole fight. A sheet filled from a stat block before this was added has neither until it is filled again or ticked." },
          { p: "Many spells are cast at *a creature you can see*: Hold Person, Healing Word, Command, Bane, Hex, Magic Missile, Sacred Flame and some fifty more. The app holds them to it. Such a spell is not cast at somebody who is Invisible or hidden, at somebody in fog or darkness, from inside fog or darkness at anybody outside it, or by a caster who is Blinded. Nothing is spent, and the refusal says why, as in \"Hold Person is for somebody its caster can see, and Sam Calloway cannot see Walter Brask in the fog.\" Every one of those the spell is cast at has to be seen, so leave out the dart of Magic Missile meant for somebody in the fog. Blindsight sees them all the same, and Truesight sees the Invisible and the hidden. The form says which spells these are before you choose one. A spell that names no sight is cast as before: a touch such as Cure Wounds, Bless, and a spell with an attack roll such as Fire Bolt, which is rolled with the fog's Disadvantage instead. A caster may always choose themselves, and a mark moved on is held to it only where the book says so, which is Hunter's Mark." },
          { p: "Some spells are for one kind of creature only: *Hold Person*, *Charm Person* and *Calm Emotions* for a Humanoid, *Animal Friendship* and *Animal Messenger* for a Beast. The app holds them to it, so a sheet says what kind of creature somebody is. A sheet taken from a stat block brings its own, such as Undead for a Skeleton; a character, and anyone whose sheet does not say, is taken as a Humanoid; and *Kind of creature* on a sheet's page, beside the Challenge Rating, says otherwise. A Druid in a Beast's form is still what they were, and a familiar is a spirit and no Beast. Cast at the wrong kind, nothing is spent and the refusal says both kinds, as in \"Hold Person is for a Humanoid, and Walter Brask is an Undead.\" The form says what a spell is for before you choose." },
          { p: "The rules that turn on a kind go by the sheet too. A Cleric's *Turn Undead* offers only who is an Undead by their sheet, and whoever has a sheet that says no kind at all; nobody else is turned, and a try at one spends nothing. A Paladin's *Divine Sense* says who in the scene is a Celestial, a Fiend or an Undead. A Construct makes the saving throw against *Shatter* with Disadvantage, and a Plant fails the one against *Blight* without a roll." },
          { p: "A Paladin's smites go with a hit. *Divine Smite*, *Searing Smite* and *Shining Smite* are cast straight after an attack of yours hits with a Melee weapon or an Unarmed Strike (a thrown Javelin counts, a Longbow does not), and a Ranger's *Ensnaring Strike* after a hit with any weapon. Until there is such a hit the spell's button in a fight reads *After a hit*. You press nobody for it: it is for the one you hit. The app rolls what the spell adds: 2d8 Radiant damage for *Divine Smite* and a d8 more for each spell slot level above the first, twice the dice when your hit was a Critical Hit, and a d8 more against a Fiend or an Undead by their sheet. Do anything else first, another spell or a walk, and the moment is gone until your next hit. Outside a fight it lasts until the narrator has told of the blow." },
          { p: "*Searing Smite* goes on burning. Whoever it hit is *seared* on their card in a fight, and as each of their turns begins the app deals the fire again, a d6 for each level of the spell slot, and then rolls their Constitution saving throw against your spell save DC. The first that succeeds ends the spell; until then it burns for a minute. You press nothing for any of it. Outside a fight there are no turns, so the fire and the saving throw are yours there: *It is already cast* rolls the saving throw." },
          { p: "*Sleet Storm* hides whoever stands in it as the fog does, and does two things more. As each of their turns begins in the sleet they make a Dexterity saving throw, and so does whoever goes in after them with a blow by hand. On a failed one they fall Prone, and the spell they are concentrating on ends at once, with no saving throw of its own: cast it around an enemy who holds a spell over your side. Whoever fell gets up as their next turn begins, for half their Speed. The sleet is hard going: getting out takes 40 feet of movement, more than most have, so the screen offers *Dash out of the sleet*, which takes the action too. Stand in your own storm and you make the saving throw too, and a failed one ends the storm." },
          { p: "*Spike Growth* asks no saving throw of anybody. Whoever it is cast around stands in the spikes, and standing still costs them nothing: it is the way through that hurts, 2d4 Piercing damage for every 5 feet travelled. Getting out is 40 feet of movement and that damage four times; going in after somebody with a blow by hand is 30 feet of movement and the damage three times before the blow. Each 5 feet are damage of their own, so a spell they hold is tried at each, and whoever is brought down goes no farther. The button says what the way costs before you press it: *Dash out of the spikes (4 × 2d4)*. An enemy the way could bring down stays where they are, or stays out, and shoots if they can." },
          { p: "*Lesser Restoration* ends one condition on whoever it is cast on: Blinded, Deafened, Paralyzed or Poisoned. Press who it is for, then cast it. What a line of the fight left on them goes, such as the hold of a Hold Person, and a card of that name is taken off them. With one of the four on them nothing has to be said; with more than one the app asks which, and spends nothing until you choose it from the list. With none it is cast all the same and its line says that it ended nothing: the app found no card and no line of the fight to end." },
          { p: "*Spare the Dying* is for somebody who lies dying. Press them, then cast it: they are Stable, still down and unconscious, and make no more Death Saving Throws until damage reaches them again. The app refuses it at anybody else, somebody on their feet, knocked out, Stable already or dead, and spends nothing on the try. It reaches 15 feet, and 30, 60 and 120 feet from levels 5, 11 and 17; in a fight on a map the squares hold it to that." },
          { p: "*Revivify* is for somebody who died within the last minute. In a fight that is ten rounds, counted from the turn they died on; outside one it is the scene you are in, as long as nobody has rested since. Press the dead person's card, or tick them on the Cast panel, then cast it: they are back with 1 Hit Point. At anybody else the app refuses it and keeps the spell slot. The diamond the spell uses up is not counted: take it off their gear yourself." },
          { p: "*Magic Weapon* makes one weapon a magic weapon for an hour. Cast it with nobody pressed for your own weapon, or press an ally first for theirs; when they have more than one weapon, choose which. The app then adds 1 to that weapon's attack rolls and damage rolls by itself, 2 with a level 3 to 5 spell slot and 3 with a level 6 or higher one, and shows the weapon's numbers with the bonus in them. A weapon with a bonus in its name, such as a Longsword +1, is magic already and is refused. Cast it again and the first one ends." },
          { p: "*Help* is beside *Grapple* and *Shove* under *Attack*: pick it and press an enemy within 5 feet of you. It takes your action and is no blow of your own. The next attack roll against that enemy by somebody else on your side, a weapon's or a spell's, has Advantage, and the enemy's card says *distracted* until then. It is over when your next turn begins, used or not. Told to the narrator in the box at the bottom, helping a friend in a fight is the same action." },
          { p: "*Hide* shows among your moves when there is somewhere to hide: behind something that covers nearly all of you, on a map or where the narrator put you, or in fog or darkness that no enemy sees into. It takes your action and a Dexterity (Stealth) check against 15. Hidden, your next attack has Advantage and attacks against you have Disadvantage. An attack roll or a spell said aloud gives you away, and a spell with no words does not. A Rogue does the same for the Bonus Action under *Features*. Told to the narrator, *I get behind the cart and hide* does it too." },
          { p: "*Search* shows among your moves while an enemy is hidden from you. It takes your action and a Wisdom (Perception) check against the total they hid with: whoever it reaches is found, and is hidden from nobody any more. One check is for everybody who is hidden, and those it does not reach stay hidden. Told to the narrator, *I look for them* does the same. The same goes the other way: once an enemy has found you, you are hidden no longer, until you hide again." },
          { p: "What a monster's hit does besides its damage is played as well, by the words of its stat block. A boar that runs 20 feet straight at somebody deals more and throws them down, a Giant Centipede's bite leaves them Poisoned until its next turn, a Ghoul's claw asks for a saving throw, and a merrow's harpoon pulls them in. The line says what came of it. What the app does not play yet, such as a curse, stands after the hit as *The book adds, for you to see to*." },
          { p: "Some hits go on working. Whoever is set on fire takes 1d4 Fire damage as each of their turns begins, until somebody presses *Put out the fire*: it takes an action, and whoever does it for themself ends up on the ground. Nothing heals somebody Chill Touch keeps from healing, and the line says so. What a Specter takes from the Hit Point maximum, or a Shadow from Strength, stays gone after the fight and comes back with a Long Rest. A Cockatrice's bite holds somebody, and turns them to stone if they fail the saving throw a second time." },
          { p: "And some monsters cling to whoever they hit, and go where they go. A Stirge drinks from them as each of its turns begins, a Cloaker has them take half of every blow that lands on it, and a Darkmantle can cover their face. *Pull it off* takes their action, or that of a friend beside them where the book lets one help, and only a Stirge comes off without a roll. Whoever cannot breathe grows a level more exhausted as each of their turns ends, and the sixth kills. It is all gone with the first breath." },
          { p: "What a monster does besides strike is played too. A dragon or a Hell Hound breathes on everybody in front of it, a Giant Spider throws its web, a Lion roars, a snake closes its coils. Enemies choose by themselves when to, and whoever you play has each as a button under *Features*. A breath is used up once it is used: as each of their turns begins the app rolls a d6, and says when it is there again. Whoever is stuck in a web has *Cut the web*, and so has a friend beside them: it is an attack at the web in place of one at somebody, fire does it twice the harm, and what is left of the web stays for the next blow. Told to the narrator, *I cut Sarah free* does the same." },
          { p: "Some of them are quicker than that. A goblin strikes and slips away, or hides behind whatever is near, all in one turn, and a spy or an assassin can run as well: it costs them their Bonus Action and leaves the action for the blow. A Bugbear Stalker grabs somebody and then hits them the better for it, a Basilisk turns its gaze on everybody in front of it, and a Will-o'-Wisp finishes whoever lies at 0 Hit Points beside it, so don't leave a friend there. A Phase Spider bites and is gone out of the world, where nothing gets to it, until it comes back on its next turn to bite again. A Wraith calls the spirit out of whoever has just died beside it, and a Specter fights on its side from then on. A creature you play yourself has the same: *Hide* and *Disengage* say what they take, and the rest is under *Features*." },
          { p: "And some are on you from farther off than they can walk. A troll charges straight at somebody, a bulette leaps over everybody between, and a Blink Dog bites and is gone to the other side of the field. An ettercap reels in whoever hangs in its web. When a gnoll or a giant hyena hurts somebody who was Bloodied already, it strikes once more there and then, so keep whoever is badly hurt away from them. A creature you play yourself has the same under *Features*: after a leap or a teleport, press the square it comes down on." },
          { p: "Whoever you strike may have an answer. A knight or a bandit captain puts a blade in the way of a blow that only just lands, a pirate captain strikes back when yours has missed for it, and an enemy who knows *Shield* or dodges like a Rogue does that. It costs them their one Reaction until their next turn, so a second blow in the same round finds nothing in its way, and neither does a shot past a Parry. What happened says so above your blow, and *Take it back* takes both. On somebody of your own side, a Parry is offered as the blow lands on them." },
          { p: "A goblin boss is worse: it pulls one of its own who stands beside it into the way, and your blow lands on them while the two change places. Strike when it stands alone, or see to its friends first. A Rust Monster goes for the metal of whoever has just hit it, and a stone giant picks an arrow out of the air and, if there is nothing left of its harm, throws it back at you. Each costs them that one Reaction too." },
          { p: "A spell can be answered too. A mage or an archmage who sees you cast something big, a *Fireball* say, tries to unmake it with *Counterspell*: you make a Constitution saving throw, and if it fails the spell comes to nothing. Your action is gone then, and your spell slot is not. Against *Magic Missile* they put up *Shield*. A mage has three of these a day for both spells, and one Reaction a round, so somebody else's blow or a small spell first can draw it out. A lich never runs out of them." },
          { p: "Some monsters cast a spell that way too. A priest asks for *Divine Aid* and strikes in the same turn, a mage is gone with *Misty Step*, and a stone golem slows everybody near it. Such a spell says *Bonus Action* in the list, costs no spell slot, and says when it is used up and what brings it back. A few do it with their action: an imp or a sprite turns invisible, and a dust mephit puts people to sleep once a day." },
          { p: "Three monsters ruin what you wear and wield. A Gray Ooze and a Black Pudding eat a point off your armor with each blow that lands, and a point off the attack rolls of any blade that hurts them, and a Rust Monster is at whatever is of metal. Your card says so (\"Chain Mail −2\"). Armor that gives no more than none would is gone, and so is a weapon five points down: it leaves what you carry, and you need another. Before that, the *Mending* cantrip makes one thing whole with each casting, once the fight is over. No rest does, and magic armor and weapons are safe." },
          { p: "And a blade is the wrong thing for two of them. An Ochre Jelly or a Black Pudding that is cut, or struck by lightning, comes apart in two, each with half of what was left in it and a turn of its own, and each can come apart again. So can one that is hurt badly enough by anything else. A club, fire or a spell of another kind leaves you with one to fight." },
          { p: "And some swallow people whole. A Giant Toad that has you in its jaws has you inside it a turn later: it is dark in there, its acid hurts you as each of its turns ends, and none of your friends gets at you. You can still strike at it, and it cannot bite while its mouth is full. Kill it, from inside or out, and *Climb out* is among your moves, for 5 feet of your own. A frog spits you out by itself. Break its hold before its next turn and it never comes to that." },
          { p: "Some do not fall when they should. A Zombie may stay on its feet after the blow that ought to have felled it. A Troll that lies there is not dead: it gets up again as its turn comes, unless fire or acid got at it first. Cut a Bloodied one badly in a single turn and a limb comes off, and fights on beside it. A golem made of flesh or clay may go berserk once it is Bloodied, and then strikes whoever is nearest, its own side too. A Hydra that takes 25 damage in one turn loses a head, and has two more by the end of its own turn unless fire got at it in between; it bites once for each. And a Magmin or a mephit bursts as it dies, over everybody near it." },
          { p: "A dragon, a lich and the like can fail a saving throw and succeed all the same, a few times a day. The line says *Legendary Resistance* when one does, so a big spell may have to be cast more than once. Most of them also act right after the turns of others, three times a round: a blow, a spell or something worse, which the line calls a *Legendary Action*. Such a monster can do more in its own lair: the form that starts a fight has a tick for that whenever it matters." },
          { p: "Others fight better for a reason. A Boar or a Berserker is at its most dangerous once it is hurt, and a Hobgoblin Captain steadies everybody of its own side within 10 feet, so draw them apart or bring the Captain down first. The roll always says why it was made with Advantage." },
          { p: "And some are bad company. Whoever begins a turn beside a Ghast may be sick from the stench, a Fire Elemental scorches everybody near it as its turn ends, and a Gibbering Mouther's babble can take a whole turn from you. A Chain Devil's look frightens whoever begins a turn within 30 feet of it. Keep your distance where you can." },
          { p: "A few do it to several of you at once. A Centaur Trooper runs over everybody in its way and leaves them lying, and a Bulette comes down on top of you from 15 feet off, so don't stand in a row. Whoever gives in to a Harpy's song does nothing but walk to her, until they shake it off at the end of a turn, somebody hurts them, or she can sing no longer: strike her, and she may lose it." },
          { p: "Some go where you cannot. A Specter or a Ghost comes straight through a wall, a spider runs over its own web as over a floor, and a Deer is gone from beside you without giving you a blow. A swarm flows right over you, and you can wade in among it: press it, and *Into their space* stands beside the attack. No healing closes a swarm up again, yours or theirs." },
          { p: "A Gelatinous Cube rolls over whoever is too slow to jump aside, and has them in the middle of it: they can hardly move or breathe, and its acid is at them every turn. A Water Elemental stops on top of people and sweeps them up the same way. Getting out takes your action, and a friend standing beside it can reach in for you: *Pull Sarah out of Gelatinous Cube* is among their moves then, and the cube's acid burns whoever does it." },
          { p: "What flies goes by its wings: over rough ground, over people's heads and up out of your reach. A Giant Owl strikes and is ten feet up again before you can swing at it. A bow or a spell reaches it there, and *Ready* has your blow waiting for when it comes down. Knock it over or hold it still in the air and it falls, which hurts it, unless it is a thing that hovers. Whoever has wings of their own on your side, a Dragonborn or a Druid as an owl, finds *How high* and *Fly there* among their moves, and goes up after it." },
          { p: "What you carry has a button too. *Items* among your moves lists what can be used of it: potions of healing and Antitoxin for your Bonus Action, and Acid, Alchemist's Fire, Holy Water, Oil or a Net, thrown in place of one of your attacks. Basic Poison goes on a blade for its next hit, or on three pieces of ammunition. While somebody lies dying beside you, *First aid* is there as well, and a Healer's Kit does it without a roll. What you use leaves your belongings, and *Take it back* puts it back. Write what you carry on *Belongings*: *2 vials of Acid* is enough. Told to the narrator, *I throw the acid at the ogre* does the same." },
          { p: "Mind the dark. At night, in a cave and in most of a dungeon nobody sees whoever stands in it, unless their kind sees in the dark: you strike badly at what you cannot see, and it strikes well at you. So carry a light. With Torches and a Tinderbox on *Belongings*, *Light a Torch* is right there in such a fight, for your Bonus Action. It keeps one hand busy until you set it down under *Items*, which costs nothing, and it burns on there, a small flame on the map. Your friends light theirs by themselves. The dark helps whoever hides in it, you as well. If the light is not what you had in mind, *Change the light* is under the map." },
          { p: "Caltrops, Ball Bearings and a Hunting Trap are laid on the ground. *Choose where* takes you to the map: press the place, and whoever comes onto it has to make a saving throw. Somebody caught in a trap gets out of it with an action, their own or a friend's beside them. What is in a *Dungeoneer's Pack* counts as carried, and after the fight *Belongings* lets you pick up what you laid." },
          { p: "*Ready* is for waiting. It takes your action: choose an attack or a spell, whom you wait for, and what: that they come within reach, move, attack or cast a spell. The first time that happens before your next turn the app does it at once, for your Reaction, and the card of whoever waits says *ready*. Somebody who comes within reach is struck before their own blow, and on a map on the square where they get there; anything else is answered as soon as it is done. It is one blow, even for somebody who has two in a turn. A spell is cast as you get ready: its spell slot is spent and you concentrate on it, so a spell you held before ends, and if nothing sets it off by your next turn it is gone. Told to the narrator, *I ready my Longbow for when one of them moves* does the same." },
          { p: "*Expeditious Retreat* takes your Bonus Action and is the Dash action as you cast it: that turn you have twice your Speed, and your action is still yours. For as long as you hold the spell, ten minutes at most, running takes your Bonus Action. On a map, walk past your Speed and the words under it say *with the Dash action, for their Bonus Action*; told to the narrator, *I dash for the door* does the same. A second run in the turn takes your action. Slipping away from somebody still takes the action." },
          { p: "Running and slipping away are two things, and each takes an action: *I run for the door and slip past them* is refused when your turn holds only one. A Rogue or a Monk has the Bonus Action for one of them, and Haste and Action Surge give an action more. Either of them alone is always yours to tell." },
          { p: "A spell you hold ends by itself when its time is over. In a fight a minute is ten rounds, so *Bless* cast in round 2 is gone as your turn of round 12 begins, and the line that gives you the turn says so." },
          { p: "*Goodberry* leaves ten berries with whoever casts it, for 24 hours of the story: a night's rest does not end them, and a day after the casting they are gone. Eating one restores 1 Hit Point. Outside a fight press *Hit Points*, pick who eats, and *Eat a berry*. In a fight *Eat a berry* stands among the moves of whoever's turn it is and takes their Bonus Action, so it is one berry a turn, and nobody who is down can be fed one. Told to the narrator, *I eat a berry* does the same. Anybody in the scene can eat one of the caster's berries; in a fight only somebody on the caster's side." },
          { p: "Some spells stand between a friend and harm: a *Death Ward* leaves them at 1 Hit Point the first time they would drop, and a *Fire Shield* burns whoever strikes by hand. *Banishment* and *Maze* take somebody where nothing gets at them until they come back. *Dispel Magic* ends the spells on whoever you cast it on." },
          { p: "*Enhance Ability* asks which ability it is for as it is cast: Strength, Dexterity, Intelligence, Wisdom or Charisma. For an hour at most, while its caster holds it, every ability check with that ability is rolled with two dice and the higher one counts, with nothing to tick: the roll's screen says so before the die is thrown, and the roll says why. With Dexterity chosen that is Initiative too, when a fight begins. Saving throws and attack rolls are not ability checks and gain nothing. A higher spell slot touches one more creature for each level above 2." },
          { p: "*Aid* gives up to three people 5 more Hit Points, and a Hit Point maximum 5 higher, for 8 hours of the story, and 5 more of both for each level of the spell slot above 2. It brings round somebody who is down. Cast again on somebody who has it, it adds only what the new casting gives beyond the first. When the 8 hours are over, or after a Long Rest, nobody keeps more Hit Points than their own maximum." },
          { p: "A card that a spell or a feature took off somebody comes back when that is taken back. *Undo* on the story's page and *Take it back* in a fight give the spell slot back, or the pool of Lay On Hands, and the card stands on them again as it did before; *Put it back* ends it once more. A card you ended by hand, or took away, is left as you set it." },
          { p: "*Protection from Poison*, *Protection from Energy* and *Stoneskin* give Resistance, and the app halves that damage by itself for as long as the spell lasts: an hour, in a fight and after it. Protection from Energy asks its damage type from a list when you cast it. Protection from Poison also ends a poisoning on whoever it is cast on, and their saving throws against being Poisoned have Advantage; when you roll such a saving throw by hand, tick that it is one." },
          { p: "*Protection from Evil and Good* guards one person against Aberrations, Celestials, Elementals, Fey, Fiends and Undead, for ten minutes at most while it is held. An attack roll of theirs against that person has Disadvantage, by hand or with a spell. A spell, a feature or a blow of theirs that would leave the person Charmed or Frightened leaves neither, and the line says why; whatever else it does still happens. Somebody one of them had already frightened or charmed stays so, and makes the saving throw against it with Advantage from then on. What an enemy is, *Kind of creature* on their sheet says: a stat block brings its own, and anyone else is taken as a Humanoid." },
          { p: "A sheet can also list the *features that change a roll*: the ones from a class, a species or a stat block that are always on, such as Reliable Talent, Danger Sense, Evasion, Improved Critical or a Halfling's Luck. There are twenty-six. The app applies each one wherever the book says it applies and names it in the roll's own line. A sheet with a class and a species has its own without a tick." },
          { p: "What a species gives is played too. An Orc who would fall to 0 Hit Points is left at 1, once before each Long Rest. An Orc's Adrenaline Rush, a Dwarf's Stonecunning, a Goliath's Large Form and a Dragonborn's Breath Weapon and Draconic Flight are under *Features* with what is left of each. A Halfling, an Elf and a Dwarf have Advantage on a saving throw against being Frightened, Charmed or Poisoned: the narrator says what a roll is against when it asks for one, a spell says it by itself, and *Roll* has a tick for it." },
          { p: "Some species let a character choose: a Goliath one of six giants' gifts, a Dragonborn their dragon, an Elf or a Gnome a lineage, a Tiefling a legacy, a Human their size and one more feat. It is asked when a character is made step by step, and on the sheet of anyone made earlier, under *Class and level*. Once saved it stays: only a High Elf's cantrip can be replaced, after a Long Rest, and one spell of Magic Initiate with each new level. The *Magic Initiate* an Acolyte or a Sage starts with, and the feat of a Warlock's *Lessons of the First Ones*, are asked in the same two places. A gift that goes with a hit is ticked before you attack, and the ones that answer a blow are offered when it lands. A Human has *Heroic Inspiration* after each Long Rest: right after a roll of theirs, one die can be thrown again, and the narrator waits for that when a roll it asked for fails. A Druid in a Beast's form has nothing of their species until they leave it." },
          { p: "A character gains experience and goes up in level. *Experience* under the line you write on adds Experience Points to the person you play: for a job done, for opponents who are down, or a number you type. When they have enough for the next level by the book's table, their sheet offers to take them up. It asks only what the new level leaves to choose, shows every change first, and keeps whatever you changed on the sheet by hand. The narrator is told nothing of experience." },
          { p: "At the levels that raise their scores a character can take a *feat* instead. Every feat of the rule book is listed with what it does, and one they cannot take says why. At level 19 the Epic Boons are first. A feat is taken for good, and the app plays what it does: a tick on an attack, a button under *Features*, or by itself." },
          { p: "*Save* on a sheet keeps whatever is chosen above it. With a class chosen, the pages begun or a new level open, Save puts that on the sheet first and then saves, and a line above it says beforehand what it will do. When something still stops it, Save keeps nothing and says what." },
          { p: "The narrator is told what each person is, in a line of words: class and level, species and background, what they are armed with, the armour they set out in and a caster's spells. It writes them as that, and is told never to write a level's number or a word of the game. It is told no other number of the sheet." },
          { p: "A world can have backgrounds of its own beside the rule book's four. *Backgrounds of this world* on the world's *Rule book* page brings them in from files, several at once, and saves one as a file again. They are offered wherever a character is made, and the app plays the feat that comes with each." },
          { p: "It can have feats of its own as well, beside the seventeen the rule book prints. *Feats of this world* on the same page brings them in from files and saves one as a file again. They are offered at each level that gives a feat, to a Human, by a Warlock's Lessons of the First Ones, and as a Fighting Style." },
          { p: "A world can have species of its own beside the rule book's nine. *Species of this world* on the world's *Rule book* page gives each a name, your own words, and one of the book's species to play as for the rules, or none. They are offered wherever a character is made." },
          { p: "Turned off again, a story goes on exactly as it did before. Playing by the rules is a choice for one world, never the way Cerberus works." },
          { where: "*Rule book* in the index, to read. A world's *Rule book* page, to play by it. A person's own page under *Characters*, for their class and sheet." },
          { young: "Checks and saving throws were played once with a real AI and went as the dice gave them. Hit Points, attacks, fights and their screen, spells, rests, belongings and everything a class gives have only been tried with a scripted stand-in." },
        ],
      },
      {
        id: "dungeon",
        title: "Dungeons on a map",
        line: "Walk your party through a dungeon seen from above, and talk to them on the way.",
        body: [
          { p: "In a world played by the *Full* rules, as [[rulebook|The rule book]] tells it, a crypt, a cave or a hideout is walked on a map. There is no list of them: when the story brings you to one, the way in stands under the story, and the app makes the place for your story. Ask somebody about work, follow the tracks, or just say that you go looking. Press *Go into* and its name, say who comes along, three at most out of those in the scene, and press *Go in*." },
          { p: "Press a square and you walk there, with the others behind you. On a keyboard the arrow keys or W, A, S and D walk too. Press a door or a thing and you walk up to it, and the button that comes up opens it, reads it or searches it. To look around, drag the map with a finger or with the right button of the mouse, and make it larger with two fingers or the wheel." },
          { p: "The narrator tells of each room as you find it, and your party talks about what you come across, in bubbles over their heads. Answer them, or say anything else, on the line under the map: the narrator answers, and knows where you are and what you have found. Walking itself asks no AI. One request as you go in writes what is told and said on the way, so the first room takes a few seconds." },
          { p: "Some rooms are not empty. When you come into one, a fight begins where you all stand, by the rules of [[rulebook|The rule book]] and on the dungeon's own squares. How many there are goes by how strong your party is. Run from it and you are back at the stairs, and they still wait for you. Whoever is down is carried until you heal them or rest in the story, and if that is your own character, nobody goes on until they are up." },
          { p: "There are traps. Whoever of you sees best may notice one in time, and everyone stops: press it to make it safe. *Search for traps* looks over the place you are in, once. What nobody sees goes off, with the saving throw and the damage the rule book gives it. What you find goes into *Belongings*. Leave and come back, and the dungeon is as you left it." },
          { p: "*Into the story* shows the same moment as a page of the story, for anything small figures can't show: the narrator keeps it short on the map and writes at the usual length there. *Back to the map* leads back. *Undo* takes back a door or a find as it does a reply, says what it took, and on the map never goes further back than where you went in. The stairs lead out." },
          { where: "In a story, *Go into* and the name of the place, when the story has brought you to one. Only in worlds whose *Rule book* page is set to *Full*." },
        ],
      },
      {
        id: "themes",
        title: "Themes",
        line: "Twelve looks, and a way to make your own.",
        body: [
          { p: "Cerberus starts in *Block letters*: the front page carried through the whole app, with page names in red blocks and tall capitals on the buttons. Eleven more themes come with it, and *Black* is the plain one. A theme is more than its colours: each has its own typeface, sizes, width of column, weight of line and shape of a face." },
          { p: "Pick one and the whole app changes at once. Nothing is restarted. The choice is saved on the PC, so the app window, a browser and a phone playing from that PC all open in it." },
          { p: "*Make my own from this* starts from any theme and lets you change every colour and number. A theme in which the words, the red or the blue could not be read is refused, with the reason. A theme saves as a file and can be brought in from one." },
          { p: "In every theme red is what Evil did and blue is what Chaos did." },
          { where: "*Settings*, under *The look*." },
        ],
      },
      {
        id: "extensions",
        title: "Extensions",
        line: "Small additions made by other people, and the switches of what came with Cerberus.",
        body: [
          { p: "An extension is put in from a link to GitHub, or from files. You read what it may use before it goes in: the story that is open, the message you are about to send, or your AI. Nobody has checked what others make, so put one in only if you trust who made it." },
          { p: "Each runs closed off from everything else. It can't reach the internet, your files, your private notes or your AI keys. One that may ask your AI things has a limit for each day, and its cost is listed beside it." },
          { p: "While one is on, *Extensions* stands among a story's other pages, and what it shows is there." },
          { p: "What came with Cerberus has switches too, under *Cerberus Core*: the story's memory, the clock, links and the rest. Before one is turned off you are told what will stop. If something goes wrong, *Report a bug* makes a file that says how everything is set, with nothing you wrote in it." },
          { where: "*Settings*, under *Extensions*, *Cerberus Core* and *Report a bug*." },
        ],
      },
      {
        id: "mystery",
        title: "Mystery",
        line: "One thing for your character to find out, with its answer settled before the first clue.",
        body: [
          { p: "It is off until you tick it. A story then has *Mystery* among its other pages. Say what it should be about, or leave that empty, and one is thought up out of the people and places in your world. It takes a few minutes, and you can play on meanwhile." },
          { p: "The page shows the question, and each thing your character finds. The first sign of it comes by itself; the rest has to be looked for where it lies. Who did it was decided before any of it was shown, so what you find adds up." },
          { p: "You can ask for the answer at any time. That tells you, and not your character: the story goes on as it was." },
          { where: "*Settings*, under *Mystery*." },
        ],
      },
      {
        id: "comfort",
        title: "Comfort",
        line: "Bigger letters, more room, less motion, and help for a keyboard or a screen reader.",
        body: [
          { p: "Seven choices that make Cerberus easier to read and to use. Nothing looks different until you choose one, and they work in every theme. They are kept on the device you set them on, because a phone and a PC want different things: nothing changes for anyone else who plays from the same PC." },
          {
            list: [
              "*Size of the letters* makes every word bigger, up to twice the size. The column the story is read in grows a little with it.",
              "*Room in the text* sets lines, letters, words and paragraphs further apart.",
              "*Read everything in Atkinson Hyperlegible* swaps the theme's typeface for one drawn so that letters are hard to mistake for one another.",
              "*Motion* decides whether the red wipe between pages, the blinking caret and words that glide are shown. To begin with Cerberus goes by what the device asks.",
              "*A thick line round whatever Tab has reached* makes it plain where you are when you play without a mouse.",
              "*Find my way without a mouse, or with a screen reader* takes the keyboard to each new page's heading, names the window after the page, and leaves Tab alone on the story page.",
              "*Say aloud, to a screen reader, as a reply is written* A screen reader is always told that the narrator is writing and when the reply is finished; this can also have the finished reply read out. A reply is never read word by word as it arrives.",
            ],
          },
          { p: "Two things are there for everyone, with nothing to switch on: the first press of Tab on a page offers *Skip to the page*, past the list of pages, and a screen reader is told when a reply starts and when it is finished." },
          { where: "*Settings*, under *Comfort*." },
          { young: "None of this has been tried with a real screen reader yet." },
        ],
      },
      {
        id: "voices",
        title: "Reading a story aloud",
        line: "Each person in their own voice, from any row of a reply.",
        needs: "voices",
        body: [
          { p: "Cerberus can read a reply aloud. It is off until you switch it on, and while it is off nothing is ever sent to a voice service." },
          { p: "Every row of a reply has a *play button* at its corner. Press it and the reply is read from that row to its end: each person in their own voice, everything else in the Narrator's. A person is given a voice on their page in the world." },
          { p: "The voices come from a service you add, or from *Cerberus's own voice*: a small model that runs on this PC, with no key and nothing to pay. It is English only and has to be downloaded once, about 263 MB, with its own button. What it reads never leaves the PC." },
          { p: "Only a paragraph of the narrator's reply is ever sent, and only when you press play. Your own lines, your private notes, memory and anything sealed are never sent." },
          { p: "Two more switches are off until you tick them. *Read new replies by themselves* reads each reply as soon as it is written, without a press, up to a limit you set. *Read on into the next reply* lets it carry on past the end of a reply until the story's newest words or until you press stop." },
          { where: "*Settings*, under *Voices*." },
          { young: "This part has been tried with a pretend voice only, not yet with a real voice service." },
        ],
      },
      {
        id: "pictures",
        title: "Pictures",
        line: "Portraits and moments of a story, drawn on your own graphics card.",
        body: [
          { p: "Cerberus can have ComfyUI draw the people and the moments of a story. ComfyUI is a free program that runs picture models. It can run on this PC or on another computer of yours, and nothing goes to a picture service on the internet. Until its address is saved, nothing about drawing shows anywhere else." },
          {
            steps: [
              "Start ComfyUI. On the PC Cerberus runs on, open *Settings*, then *Pictures*, and type its address.",
              "Press *Save*. Cerberus says whether ComfyUI answers and looks for the files *Anima* and *Moss Image* need.",
              "Press *Change* beside a way to draw, then *Check it*, to see whether anything is missing.",
            ],
          },
          { h: "Characters" },
          { p: "A person's page has *Draw a picture*. The words come from how they look, and you can change them or have the AI write them. The picture is shown first. It is theirs once you press *Use this picture* and then *Save*." },
          { h: "Moments" },
          { p: "Beside each reply is *Picture this*. The note-taker's AI describes the moment, and the picture goes under the reply. *Draw again* takes other words or another way to draw, and *The one before* brings the last one back. *Settings* can also draw one by itself every few replies; that is off until you choose it." },
          { p: "The AI that describes a moment is told only what your screen shows: the newest lines, the place, and how people look. Your private notes and anything sealed are never in it." },
          { h: "Your own workflows" },
          { p: "*Add a way* takes any ComfyUI workflow saved with Export (API). Put %prompt% in it where the description goes." },
          { where: "*Settings*, under *Pictures*." },
        ],
      },
    ],
  },
  {
    title: "Keeping it",
    chapters: [
      {
        id: "devices",
        title: "Playing from another device",
        line: "A phone or another computer, through a tunnel, behind a password.",
        body: [
          { p: "Cerberus runs on one PC and stays there, with your keys and your worlds. It can also be opened from a phone or another computer, through a free tunnel from Cloudflare." },
          {
            steps: [
              "At the PC, open *Phone link*. It is among the words down the side, beside *Settings*.",
              "Set a password of at least 15 characters, or press *Make one for me*. Keep it somewhere safe: Cerberus cannot show it again.",
              "Press *Switch on*. The tunnel needs a small program from Cloudflare, called cloudflared. If the PC does not have it, press *Get it for me*: Cerberus fetches it from Cloudflare's own releases page, checks that it is the file Cloudflare published, and keeps it in its data folder.",
              "After a few seconds a code appears. Point the phone's camera at it, or open the address under it on the other device, and sign in.",
            ],
          },
          { p: "While the link is on, the word *Phone link* says so on every page that lists it. *Switch off* on the same page closes the door at once." },
          { h: "What keeps it safe" },
          {
            list: [
              "The code holds the address and nothing else, and Cerberus draws it itself: the address is never sent anywhere to be made into a picture. Whoever scans it is still asked for the password.",
              "Nothing is answered without the password, and wrong ones are made to wait longer and longer until the door shuts.",
              "A saved key is never shown again on any device, only its last few characters. From another device it is never sent to a new address either: point a connection somewhere else there, and the key has to be typed again.",
              "A device that has signed in can do everything the PC can, deleting included. *Settings* lists the devices that are signed in and can sign any of them out.",
              "A reply is written on the PC. If the phone locks half way, the reply is finished and saved all the same.",
            ],
          },
          { p: "On an Android phone, *Full screen* at the top of a page takes the browser's own bars away. *Leave full screen*, or the phone's Back, brings them back." },
          { p: "The address is a new one every time the tunnel starts, so scan the code or send the address to your phone before you leave the PC." },
          { where: "*Phone link* has the switch and the code. *Settings*, under *Playing from other devices*, has the rest: who is signed in, what happened at the door, a new password. Both are on a signed-in phone too: a new password asks there for the old one, and switching the link off asks first, because it cuts that phone off." },
        ],
      },
      {
        id: "files",
        title: "Where your stories are",
        line: "One folder on this PC. How to back it up and bring it back.",
        body: [
          { p: "Everything is saved on this PC, in Cerberus's data folder, and nowhere else. Each world is one file with every story in it. The settings and the AI connections, with any keys, are in a file of their own. On Windows the keys are encrypted, and only your own Windows account on that PC can unlock them." },
          { h: "Backups" },
          { p: "Cerberus backs up each world by itself, about ten minutes after you stop playing and about once an hour while you play. *Backups* in *Settings* lists them and brings one back as a new world. Pick a second place there, on another drive or in a cloud folder, so that a broken disk doesn't take both." },
          { p: "Worlds and settings from an earlier Cerberus are copied over at the start. The old files are never changed, so the earlier version still finds everything as it left it. What you play in one version is not in the other." },
          { p: "To keep one yourself, *Save a backup*, in a world's index, gives you that one world as a single file, which only Cerberus reads. Keys are not in it. *Restore a backup* on the Worlds page adds such a file back as a new world. Copying the whole data folder backs up everything at once." },
          { h: "Deleting, and putting back" },
          { p: "A story, a person, a place or a whole world can be deleted from the screen. Each asks first, and says what goes and what stays. None of it destroys anything: under each list is what was deleted from it, with *Put it back*, which brings it back as it was. The one step that cannot be taken back is *Delete for good*, beside a deleted world on the Worlds page." },
          { p: "A deleted story leaves what the world learned from it: its memory notes, its history and its rumours all stay." },
          { h: "What leaves this PC" },
          { p: "Cerberus sends your story to the AI you connected, because that is what writes it. It sends it nowhere else." },
          { where: "*Save a backup* is among the words beside a world's pages. *Restore a backup* on the *Worlds* page. *Rename or delete* beside a story; *Delete this world* under *About this world*." },
        ],
      },
      {
        id: "window",
        title: "One window",
        line: "Cerberus is one app window. Everything else runs out of sight.",
        body: [
          { p: "Cerberus opens as one window. The story server, the door for other devices, the tunnel and the model for search by meaning all run in the background with no window of their own. Closing the window stops all of it, except while playing from other devices is switched on." },
          { p: "*Running in the background*, in Settings, lists each of them and says whether it is up." },
          { p: "It can also be used the other way: started from a console and opened in a browser. The app is the same either way." },
          { where: "*Settings*, under *Running in the background*." },
        ],
      },
      {
        id: "update",
        title: "Updating Cerberus",
        line: "Settings fetches a newer version of Cerberus, or another branch of it.",
        body: [
          { p: "*Look for updates* asks whether there is a newer version and lists what it would bring. It changes nothing. *Update* fetches it. Opened as its own window, Cerberus then starts over by itself; started from a console, close it and start it again." },
          { p: "There is one version to play, called the main version. A tick box under it shows every other branch there is. *Switch* asks first, then moves Cerberus to that branch at its newest version." },
          { p: "Your worlds are not part of an update. Before a new version opens them for the first time, a copy of them as they were is kept beside them in the folder *kept-before-update*, the last three, so there is a way back." },
          { p: "An update never writes over a file of Cerberus's own that was changed on this PC. It says which file and stops." },
          { p: "The old version, from before the graph database, is among the other branches. It has none of what was played since. A phone or another computer that has signed in can look, update and switch to another branch as well. It asks first, because Cerberus starting over cuts it off for about a minute. The tunnel's address stays the same, and the page comes back by itself. Before it switches, it looks at the other branch: if the version there could not switch branches from another device, it says so, since the way back would then be at the PC only." },
          { where: "*Settings*, under *Update*." },
        ],
      },
    ],
  },
];

/** The chapters a copy of Cerberus with these parts has, in their groups, with empty groups left out. */
export function chaptersFor(has: Record<Part, boolean>): GuideGroup[] {
  return GUIDE.map((g) => ({ title: g.title, chapters: g.chapters.filter((c) => !c.needs || has[c.needs]) })).filter((g) => g.chapters.length > 0);
}
