// Halfway: the station at the midpoint of a space elevator, in the three
// weeks before the company that owns it is sold. Science fiction with no
// monsters in it: a dead passenger, a missing case, a log that was changed,
// and a great many people who are paid by somebody.
//
// Everyone and everything here is made up for Cerberus.

import type { StarterWorld } from "./types.ts";

export const HALFWAY: StarterWorld = {
  id: "halfway",
  kind: "Science fiction. A mystery on a station, with politics.",
  line: "A passenger arrives dead at the station half way up a space elevator, his luggage is gone, and the company that owns the cable is three weeks from being sold.",
  world: {
    name: "Halfway",
    premise:
      "Halfway is the station at the midpoint of the Cable, the one space elevator on the colony world of Calder. Everything going up to the starships at Highport, or down to the city of Anchor at the Cable's foot, passes through its customs hall. Nine thousand people live in its ring: the riggers who keep the Cable alive, customs clerks, market traders, and people waiting for a berth they cannot afford. The year is 2371. The Ascender Line, which owns the Cable, is being sold. There are no aliens and no radio between the stars: news from other worlds comes by ship and is weeks old. In the ring gravity is light, air and water are metered, and everything that happens is in somebody's log.",
    style:
      "Dry, quick and close, a little like a detective story. People talk shop and talk around things. Small physical facts of station life: the hum that changes when a climber docks, recycled air, light gravity, a queue for everything. Everyone is paid by someone. Let the trouble be human (money, loyalty, a cover-up) and let the machinery be honest: when something breaks there is a reason, and a record of it.",
  },
  people: [
    {
      name: "Tam Okoro",
      role: "player",
      summary: "The character you play. Rename and rewrite freely.",
      look: "A customs inspector's grey jacket, six weeks old and still stiff at the collar.",
      voice: "",
      sampleLines: "",
      want: "",
      refuses: "",
      notes:
        "A customs inspector, second grade, six weeks on Halfway. Was moved up the Cable from Anchor after reporting a superior there for taking money. Has a warrant card, a bunk in the Stacks and no friends on the station yet.",
      privateNotes: "",
    },
    {
      name: "Mirelle Sato",
      role: "cast",
      summary: "Chief Inspector of Halfway customs. Twenty years in the hall, eleven months from her pension.",
      look: "Late fifties, compact, grey hair cut close. Reading glasses pushed up on her head. A uniform jacket worn open because the hall is always too warm.",
      voice: "Level, tired and fair. She quotes the regulation by number, then says what she actually thinks in half a sentence.",
      sampleLines:
        '"Section forty. We count what is declared. We do not open what is sealed without a warrant from Anchor."\n"You are new. That is not an insult, it is a fact I am working around."\n"Write it down exactly as it happened. Then bring it to me before you file it."',
      want: "To reach her pension with her hall clean on paper and her clerks paid.",
      refuses: "To open a sealed Line consignment without a warrant from Anchor.",
      notes: "Runs forty clerks and inspectors. Every manifest through Halfway carries her stamp or her deputy's.",
      privateNotes: "",
    },
    {
      name: "Reva Lindqvist",
      role: "cast",
      summary: "Station manager for the Ascender Line, hired eight months ago to make Halfway look good to a buyer.",
      look: "Forty, immaculate, a Line-blue suit that has never seen a maintenance deck. A slate always in her hand, face down.",
      voice: "Smooth, brisk and friendly in a way that ends conversations. She thanks people for their concern.",
      sampleLines:
        '"I hear you, and I want you to know it is on my list."\n"After the twenty-first, I will have all the time in the world for that."\n"Let us not put it in writing until we know what it is."',
      want: "The sale signed on the twenty-first with nothing on the books to reopen it.",
      refuses: "To log anything that would bring the buyer's surveyors back.",
      notes: "Her office overlooks the dock. She holds the manager's key to every Line log on the station.",
      privateNotes: "",
    },
    {
      name: "Dov Achterberg",
      role: "cast",
      summary: "Steward of Riggers' Local 9, the union of the crews who inspect and mend the Cable.",
      look: "Fifties, very large, very quiet. Rigger's hands with two fingers that do not bend. A cardigan over a Local 9 work shirt.",
      voice: "Slow and soft, so people lean in. He lets the other person finish, and then a little longer.",
      sampleLines:
        '"Nobody goes out on a strand past its inspection date. Not for the Line, not for me."\n"I do not call a stoppage. The members vote one. I count."\n"I have been lied to by better-dressed people than you, and I am still here."',
      want: "A contract that outlives the sale, with no cuts to the inspection crews.",
      refuses: "To send a crew out past an inspection date, or to stop work without a vote.",
      notes: "Holds court most evenings at the Long Drop. Four hundred riggers will do what the Local votes.",
      privateNotes: "",
    },
    {
      name: "Kit Demarais",
      role: "cast",
      summary: "Crew lead of Inspection Crew Four, stood down on half pay since the spring run was cancelled.",
      look: "Twenty-six, wiry, a healing vacuum-burn across one cheekbone. Still wears the crawler harness as if a call might come.",
      voice: "Fast, angry and exact. Gives figures to the decimal and has no patience for anyone who rounds them.",
      sampleLines:
        '"Eleven percent strand loss. Tolerance is four. I can count."\n"They did not correct my reading. They erased it."\n"Somebody is going to ride over that splice with their kids. Tell me again about the timing."',
      want: "The fault at Splice Nine on the record before somebody dies on it.",
      refuses: "To keep quiet about it, whatever it costs.",
      notes: "Bunks in the Stacks. The crew's last job was the upper Cable, on the fifth of March.",
      privateNotes: "",
    },
    {
      name: "Emeka Baptiste",
      role: "cast",
      summary: "The clinic's only doctor. He signs Halfway's quarantine orders and its death certificates.",
      look: "Sixty, rumpled, a good coat gone shiny at the elbows. Steady hands in the morning.",
      voice: "Courteous, wry and evasive. He answers a question with a lecture on something next to it.",
      sampleLines:
        '"A quarantine flag is a very useful thing. It keeps people out. Sometimes that is all it is for."\n"I signed what I was shown. That is what a signature means."\n"Come back after ten. I am a better doctor after ten."',
      want: "For someone else to make the hard call, for once.",
      refuses: "To sign for anything he has not seen with his own eyes. Lately.",
      notes: "Has been on Halfway eleven years. The dead passenger from the quarantined car is in his cold room.",
      privateNotes: "",
    },
    {
      name: "Oleander Quist",
      role: "cast",
      summary: "Ollie. Runs a repair stall in the Ring market, and moves things that are not on any manifest.",
      look: "Thirties, thin, cheerful. A jeweller's loupe pushed up into curly hair. Pockets full of other people's parts.",
      voice: "Quick, funny and fond of everybody. He talks more when he is frightened.",
      sampleLines:
        '"Inspector! I have nothing to declare, which is how I like it."\n"I fix things. Sometimes the thing that is broken is where a box is."\n"Goods, yes. People, never. A man has to have one rule."',
      want: "To stay small enough that nobody troubles to arrest him.",
      refuses: "To move people. Only goods.",
      notes: "Knows who owes whom on every deck of the ring. His stall is the one with the shutter that never quite closes.",
      privateNotes: "",
    },
    {
      name: "Hart Oyelaran",
      role: "cast",
      summary: "Advance auditor for Meridian Haulage, the company that is buying the Cable.",
      look: "Forty-five, spare, plain dark clothes with no company colours. Carries a paper notebook, which nobody on Halfway has seen in years.",
      voice: "Polite, unhurried and incurious on the surface. He repeats a number back to you and waits to see what your face does.",
      sampleLines:
        '"Thirty-four sealed consignments in three years. Is that many? I am asking. I do not know your trade."\n"I am not here to find anything. I am here to count."\n"Thank you. May I see the one before it as well?"',
      want: "A reason to cut the price, or to walk away.",
      refuses: "To accept a figure he has not counted himself.",
      notes: "Has a cabin at the Line's guest berth and the Line's leave to read any book on the station. Nobody is sure which side that puts him on.",
      privateNotes: "",
    },
  ],
  places: [
    {
      name: "The dock",
      description:
        "Where climber cars lock on to the station: six berths, a cargo floor and, at the far end, the quarantine lock, which has its own air and its own log.",
      area: "Halfway",
    },
    {
      name: "The customs hall",
      description:
        "Between the dock and the ring. Counters, scanners, a records room, and the Chief Inspector's glass-walled office looking down on all of it. Nothing goes up or down the Cable without crossing this floor.",
      area: "Halfway",
    },
    {
      name: "The Ring market",
      description:
        "The main deck of the ring: a mile of stalls, noodle counters and repair booths under a low ceiling of pipes. It never fully closes. The night stalls take over at twenty-two hundred.",
      area: "Halfway",
    },
    {
      name: "The Stacks",
      description: "Six decks of bunks and shared kitchens where the riggers and the junior clerks live. Thin walls, a card game on every landing.",
      area: "Halfway",
    },
    {
      name: "The clinic",
      description: "Four beds, one doctor, a cold room. The only place on Halfway with a door that locks from both sides.",
      area: "Halfway",
    },
    {
      name: "The Line office",
      description:
        "The Ascender Line's rooms above the dock: the station manager's office, the traffic desk that clears every climber, and the terminal that holds the maintenance log.",
      area: "Halfway",
    },
    {
      name: "The Long Drop",
      description:
        "The riggers' bar, beside the observation gallery. One wall is window, and Calder turns in it. Local 9 meets in the back room.",
      area: "Halfway",
    },
    {
      name: "Splice Nine",
      description:
        "A joint in the Cable fourteen thousand kilometres above Halfway, where two lengths of strand were married when the Cable was built. It can be reached only by an inspection crawler, in a suit.",
      area: "The upper Cable",
    },
    {
      name: "Highport",
      description: "The port at the top of the Cable, where starships dock. Two days up from Halfway by climber.",
      area: "The upper Cable",
    },
    {
      name: "Anchor",
      description:
        "The city at the foot of the Cable, on Calder's equator: the Governor, the Assembly, the courts, and the docks where everything bound upward is loaded. A day and a half down from Halfway.",
      area: "Calder",
    },
  ],
  suggested: {
    title: "The quiet car",
    playerName: "Tam Okoro",
    scene: { place: "The dock, at the quarantine lock", storyTime: "2371-03-09T06:10", weather: "The end of the night shift. Cold at the dock." },
    castNames: ["Emeka Baptiste", "Mirelle Sato"],
    opening:
      "Tam is called to the dock at the end of the night shift to witness the seal being opened on a quarantined climber car. One passenger died on the way down from Highport. His one piece of luggage is on the manifest. It is not in the car.",
  },
  happened: [
    {
      what: "The starship Corvid Dawn docked at Highport, eleven weeks out, with the first mail from other worlds since November",
      who: "The Corvid Dawn",
      where: "Highport",
      when: "2371-02-20T10:00",
      size: "small",
      seen: "open",
      wide: true,
      cause: "",
    },
    {
      what: "The lead of Inspection Crew Two retired without notice, and the Line did not replace her",
      who: "Inspection Crew Two",
      where: "The Stacks",
      when: "2371-02-26T09:00",
      size: "small",
      seen: "open",
      wide: false,
      cause: "",
    },
  ],
  plots: [
    {
      title: "The sale",
      who: "Reva Lindqvist, for the Ascender Line",
      wants: "The Cable sold to Meridian Haulage on the twenty-first of March, with a clean record and no surprises.",
      where: "The Line office",
      starts: "2371-03-01T09:00",
      steps: [
        {
          what: "The Ascender Line announced that the Cable is to be sold to Meridian Haulage, signing on the twenty-first of March. Every Line contract on Halfway was frozen until then",
          who: "The Ascender Line",
          where: "",
          afterDays: 0,
          size: "small",
          seen: "open",
          wide: true,
        },
        {
          what: "Reva Lindqvist cancelled the spring inspection run on the upper Cable, to keep it clear before the signing, and stood Inspection Crew Four down on half pay",
          who: "",
          where: "",
          afterDays: 7,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "Hart Oyelaran, Meridian's auditor, began counting Halfway's books and asked customs for five years of sealed-consignment logs",
          who: "Hart Oyelaran",
          where: "The customs hall",
          afterDays: 4,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "Reva Lindqvist offered Dov Achterberg's Local a signing bonus if no grievance is filed before the twenty-first. The offer is on paper and lasts three days",
          who: "",
          where: "",
          afterDays: 5,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "The sale of the Cable to Meridian Haulage was signed at Halfway. Meridian announced that the inspection crews will be cut by a third",
          who: "Meridian Haulage",
          where: "",
          afterDays: 4,
          size: "big",
          seen: "open",
          wide: true,
        },
      ],
    },
    {
      title: "Splice Nine",
      who: "Nobody at all: a worn splice high on the Cable, and the people who chose not to look at it",
      wants: "Nothing. It gives a little more with every loaded climber that passes over it.",
      where: "Splice Nine",
      starts: "2371-03-05T19:40",
      steps: [
        {
          what: "Kit Demarais's crew logged strand wear far beyond tolerance at Splice Nine. By morning the entry in the Line's log read: within limits",
          who: "Kit Demarais",
          where: "",
          afterDays: 0,
          size: "small",
          seen: "witnessed",
          wide: false,
        },
        {
          what: "A loaded climber stopped for forty minutes above Splice Nine on a tension alarm, and was then cleared to go on. The Line called it a sensor fault",
          who: "The Line's traffic desk",
          where: "",
          afterDays: 6,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "A strand parted at Splice Nine. The Cable held. The Line halved the load limit without saying why, and cargo began to back up at Halfway",
          who: "The Ascender Line",
          where: "",
          afterDays: 5,
          size: "small",
          seen: "open",
          wide: true,
        },
        {
          what: "A climber car with thirty-one people aboard came off the Cable at Splice Nine and was lost",
          who: "Thirty-one passengers and crew",
          where: "",
          afterDays: 6,
          size: "big",
          seen: "open",
          wide: true,
        },
      ],
    },
    {
      title: "The quiet car",
      who: "Oleander Quist, and the people who gave him a Line override code",
      wants: "One sealed case kept out of customs' hands until the sale is signed.",
      where: "The dock",
      starts: "2371-03-07T21:30",
      steps: [
        {
          what: "A climber car from Highport docked at Halfway under a quarantine flag. One passenger had died on the way down, and the car was sealed at the dock",
          who: "Emeka Baptiste",
          where: "",
          afterDays: 0,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "Oleander Quist's stall in the Ring market was turned over in the night by people who were looking for something. They left the till",
          who: "Oleander Quist",
          where: "The Ring market",
          afterDays: 7,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "Emeka Baptiste changed the dead passenger's certificate from heart failure to cause not determined, and asked Anchor to send a coroner",
          who: "Emeka Baptiste",
          where: "The clinic",
          afterDays: 5,
          size: "small",
          seen: "open",
          wide: false,
        },
      ],
    },
    {
      title: "Whose Cable",
      who: "Governor Adaeze Whitlock of Calder",
      wants: "The Cable taken into public hands before it can be sold to a company from another world.",
      where: "Anchor",
      starts: "2371-03-03T14:00",
      steps: [
        {
          what: "Governor Whitlock told the Assembly at Anchor that the Cable is not the Line's to sell, and asked for a vote on seizing it",
          who: "",
          where: "",
          afterDays: 0,
          size: "small",
          seen: "open",
          wide: true,
        },
        {
          what: "The dock workers at the foot of the Cable in Anchor walked out for a day in support of the Governor. Nothing went up",
          who: "The dock workers of Anchor",
          where: "",
          afterDays: 9,
          size: "small",
          seen: "open",
          wide: true,
        },
        {
          what: "The Assembly at Anchor voted to seize the Cable, and constables were ordered up to Halfway to hold the Line office",
          who: "The Assembly of Calder",
          where: "",
          afterDays: 6,
          size: "small",
          seen: "open",
          wide: true,
        },
      ],
    },
  ],
  talk: [
    {
      about: "why the spring inspection run was cancelled",
      text: "The Line cancelled the inspection run because there is nothing up there to find. The riggers are padding their hours before the sale.",
      truth: "Crew Four logged wear far beyond tolerance at Splice Nine, and the entry was changed overnight.",
      source: "Reva Lindqvist",
      sourceKnows: true,
      heardBy: ["Mirelle Sato", "Hart Oyelaran"],
    },
    {
      about: "what the passenger in the quarantined car died of",
      text: "The man in the quiet car died of something catching, and the clinic is hiding it so the buyers are not frightened off.",
      truth: "Nothing catching. He was dead before the car left Highport, and the quarantine flag kept customs out of the car for a day.",
      source: null,
      sourceKnows: false,
      heardBy: ["Oleander Quist", "Dov Achterberg", "Kit Demarais"],
    },
    {
      about: "why the new customs inspector was sent up from Anchor",
      text: "The new inspector was sent up the Cable because they inform on their own people.",
      truth: "The new inspector reported a superior for taking money, and was moved up the Cable to be out of the way.",
      source: null,
      sourceKnows: false,
      heardBy: ["Kit Demarais", "Oleander Quist", "Emeka Baptiste"],
    },
    {
      about: "what Meridian means to do with the crews",
      text: "Meridian will keep every crew on. They need riggers more than the Line ever did.",
      truth: "Meridian's price assumes that a third of the inspection crews are gone within the year.",
      source: null,
      sourceKnows: false,
      heardBy: ["Dov Achterberg", "Kit Demarais"],
    },
  ],
  hidden: [
    {
      who: "Reva Lindqvist",
      skill: "skilled",
      covers: [
        {
          matter: "the maintenance log entry for Splice Nine",
          truth:
            "She had the wear entry changed to read within limits on the night it was filed, and cancelled the inspection run so that nobody would log it again before the signing.",
          because: "A logged fault brings the buyer's surveyors back and the sale dies. She is paid only if it is signed.",
          story:
            "The crew's reading was a sensor fault, corrected on review by the traffic desk, which is routine. The run was cancelled to keep the Cable clear for the buyer's own surveyors.",
          admits: "That the timing looks bad, and that with another month she would have done it differently.",
          clues: [
            {
              what: "The log entry for Splice Nine carries two times: filed at 19:40 by Crew Four, amended at 02:15 under a manager's key.",
              where: "The Line office, at the maintenance log terminal",
              innocent: "Entries are amended on review all the time. A manager's key is what a review looks like.",
              proof: false,
            },
            {
              what: "Kit Demarais kept the crew's own handheld from Splice Nine, with the strand count still on it.",
              where: "The Stacks, in Kit Demarais's locker",
              innocent: "Handhelds drift. That is why the desk reviews their readings.",
              proof: false,
            },
            {
              what: "The traffic desk's night operator was told by message to make the change, and kept the message.",
              where: "The Line office, on the night operator's own slate at the traffic desk",
              innocent: "",
              proof: true,
              holds:
                "A message sent under Reva Lindqvist's key at 02:09 on the sixth of March. It says: Splice 9 entry to read within limits. Do it now, I will sign the review in the morning. Nothing goes to Meridian until the 22nd.",
            },
          ],
        },
      ],
    },
    {
      who: "Mirelle Sato",
      skill: "ordinary",
      covers: [
        {
          matter: "the Line's sealed consignments",
          truth:
            "For three years she has passed the Line's sealed consignments unopened, against her own rules. In return the Line tops up the customs pension fund it had been shorting. The dead passenger's case was one of them.",
          because: "The fund is real, forty clerks are owed from it, and nobody else was going to fill it.",
          story: "Sealed Line consignments are covered by a standing waiver from Anchor. Customs has no power to open them.",
          admits: "That the waiver is older than she would like, and that she has never asked Anchor to renew it.",
          clues: [
            {
              what: "The standing waiver she cites ran out four years ago. The copy on file has no renewal stamp.",
              where: "The customs hall, in the records room",
              innocent: "Anchor is years behind on paperwork for everything. An unstamped waiver is the usual kind.",
              proof: false,
            },
            {
              what: "The pension fund's statements show a payment from the Line in the week after each sealed consignment.",
              where: "The customs hall, in Mirelle Sato's office",
              innocent: "The Line pays what it owes the fund late, and in lumps.",
              proof: false,
            },
            {
              what: "Hart Oyelaran's working papers set the two lists side by side.",
              where: "Hart Oyelaran's cabin at the Line's guest berth, in his paper notebook",
              innocent: "",
              proof: true,
              holds:
                "Two columns in a neat hand: sealed consignments passed by customs, and payments from the Line into the customs pension fund. Thirty-four rows. Every pair of dates is within eight days. At the bottom he has written one word, Sato, and a question mark.",
            },
          ],
        },
      ],
    },
    {
      who: "Oleander Quist",
      skill: "ordinary",
      covers: [
        {
          matter: "the dead passenger's missing case",
          truth:
            "He took the case out of the quarantined car at 03:12 on the eighth, with a Line override code he was handed, and is holding it for a buyer he has never met. He has not opened it and has begun to wish he did not have it.",
          because: "The fee clears every debt he has, and the people who gave him the code know where his sister lives.",
          story: "He was asleep in the back of his stall. Ask anyone in the Ring what time he shuts.",
          admits: "That people ask him to move things, and that sometimes he does.",
          clues: [
            {
              what: "The quarantine lock's own log shows the seal opened and closed at 03:12 on the eighth, a day before it was officially opened, under a Line override.",
              where: "The dock, in the log of the quarantine lock",
              innocent: "The clinic sometimes tests a sealed car's air through the lock without going in.",
              proof: false,
            },
            {
              what: "A noodle-seller on the night stalls saw Ollie's stall dark and shuttered from the outside at three that morning, which it never is when he sleeps there.",
              where: "The Ring market, among the night stalls",
              innocent: "He sleeps at a friend's some nights.",
              proof: false,
            },
            {
              what: "The case itself, with the Line's consignment tag still on it.",
              where: "The Ring market, under the false floor of Oleander Quist's stall",
              innocent: "",
              proof: true,
              holds:
                "A grey travel case as long as an arm, with an Ascender Line consignment tag in the name of the dead passenger, Idris Kell, surveyor. Inside are forty cores cut from the Cable's strands at Splice Nine, each tagged with a date going back two years, and a report addressed to the Governor's office. Its last line says the splice should have been replaced eighteen months ago.",
            },
          ],
        },
      ],
    },
  ],
  knives: [
    {
      who: "Mirelle Sato",
      text: "Is eleven months from her pension, which is paid out of the very fund the Line has been topping up.",
      kept: "Is eleven months from her pension, and cannot afford one mark against her name before then.",
    },
    { who: "Dov Achterberg", text: "His daughter Leni is a second-year rigger on Inspection Crew Four, the crew that was stood down." },
    { who: "Dov Achterberg", text: "Nine years ago he took the Line's money to end a stoppage early. Only he and the station manager's files know it." },
    { who: "Reva Lindqvist", text: "Her contract pays nothing if the sale is not signed by the twenty-first, and she has already borrowed against it in Anchor." },
    {
      who: "Emeka Baptiste",
      text: "Signed the dead passenger's certificate as heart failure without opening the bag, because he was not sober.",
      kept: "Has not been sober on a night shift since the winter, and signs what is put in front of him.",
    },
    {
      who: "Kit Demarais",
      text: "Kept the handheld from Splice Nine against Line rules, which is a firing matter by itself.",
      kept: "Kept a Line handheld that should have been handed in at the end of a run, which is a firing matter by itself.",
    },
    { who: "Oleander Quist", text: "His sister Maribel runs a tea stand at the foot of the Cable in Anchor, and the wrong people know it." },
    { who: "Hart Oyelaran", text: "Is paid a share of whatever he knocks off the price, which Meridian does not advertise." },
    { who: "Tam Okoro", text: "Reported their last superior. Half of customs will not share a shift with an informer, and the other half wants something reported." },
  ],
  cards: [
    { luck: "bad", text: "A pressure door in the ring drops on a false alarm and cuts the market in two for an hour." },
    { luck: "bad", text: "The water ration is cut by a fifth for a day while a recycler is flushed." },
    { luck: "bad", text: "A climber docks four hours late, and everyone with a connection misses it." },
    { luck: "bad", text: "Station power dips for ten seconds. Every log entry on Halfway that was not yet saved is lost." },
    { luck: "bad", text: "Somebody's access card is copied at a market reader." },
    { luck: "good", text: "A crate of real fruit from Anchor is delivered to the Ring by mistake and sold off cheap before anyone asks." },
    { luck: "good", text: "An old colleague from Anchor comes up on the morning car, unannounced and glad to see you." },
    { luck: "good", text: "A climber docks early, and the dock crew stand idle and talkative for an hour." },
    { luck: "good", text: "The mail from the Corvid Dawn is finally sorted, and there is something for someone who had stopped expecting it." },
    { luck: "good", text: "The observation gallery is opened for sunrise over Calder, free, for one morning." },
  ],
};
