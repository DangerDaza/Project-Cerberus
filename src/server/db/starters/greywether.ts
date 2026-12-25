// Greywether: a walled wool town under a mountain pass, in the weeks before
// the snow shuts it. Low fantasy, and written to give a player things to do:
// a gate to side with or against, a road that is about to close, and
// something on the high pasture that folds what it takes.
//
// Everyone and everything here is made up for Cerberus. The story dates are
// in the year 412 by the town's own count; the months are the ones we know.

import type { StarterWorld } from "./types.ts";

export const GREYWETHER: StarterWorld = {
  id: "greywether",
  kind: "Low fantasy. A town, a mountain road and what lives above it.",
  line: "The last caravan of the year waits at a toll gate, the warden is ill, and something on the high pasture leaves the fleeces folded.",
  world: {
    name: "Greywether",
    premise:
      "Greywether is a walled wool town at the foot of the Shear, the one pass through the Tallfells that a cart can cross. It lives on two things: sheep, and the toll every caravan pays at its gate. The year is 412 by the toll book, and the first snow closes the pass every year at about the start of November: whoever is on the wrong side of it then stays there until spring. Magic is small and rare here: a hedge-witch's charm may work, the chapel's lamp has burned for two hundred years without oil, and things older than the town live high in the fells. Nobody in Greywether has ever met a wizard. Steel, wool, mud, debts and oaths are what matter.",
    style:
      "Earthy and brisk. Weather, hunger, cold hands, the smell of wet wool and lamp smoke. People bargain: nothing is free and nobody explains themselves twice. Danger is sudden and physical, and it costs something. Give the player things to do and choices with a price: who to side with, what to carry, which road to take before the snow.",
  },
  people: [
    {
      name: "Wren Aldous",
      role: "player",
      summary: "The character you play. Rename and rewrite freely.",
      look: "Road-worn. A good sword, a mended coat and a mule that bites.",
      voice: "",
      sampleLines: "",
      want: "",
      refuses: "",
      notes:
        "A hired blade who came up from the lowlands guarding Ottoline Reave's caravan and was paid off at the gate when she cut her guard to save coin. Has nine days' money, a room at the Fleece and no way home before spring unless something changes.",
      privateNotes: "",
    },
    {
      name: "Hesper Dunmore",
      role: "cast",
      summary: "Toll-warden of Greywether for twenty-six years. She holds the gate keys and the toll book.",
      look: "Sixty-one, tall, gone thin inside a heavy grey mantle. A ring of iron keys at her belt that she touches when she is thinking. A handkerchief always in her sleeve.",
      voice:
        "Dry, exact and short of breath. She asks a question and waits out the silence. She never raises her voice, because a gate has never needed her to.",
      sampleLines:
        '"The toll is the toll. It was the toll for your grandfather."\n"Sit down, Aldric. You are blocking my light."\n"I have buried three stewards and a husband. I will decide when I am tired."',
      want: "To leave the gate in hands the town will follow, and to settle that before the snow.",
      refuses: "To be seen weak, and to name her son warden only because he is her son.",
      notes:
        "Her word is law at the gate and custom everywhere else in town. She has not left the toll house in nine days, which the town has noticed.",
      privateNotes: "",
    },
    {
      name: "Aldric Dunmore",
      role: "cast",
      summary: "The warden's son, captain of the gate guard. Brave, well liked and bad with money.",
      look: "Thirty-four, broad, a broken nose set crooked. A captain's red sash over a mail shirt he keeps better than his purse.",
      voice: "Open and warm, quick to laugh and quick to take offence. Talks to everyone as if they had already agreed.",
      sampleLines:
        '"You came in with the caravan? Then you have seen the worst of her. Have a drink."\n"It is my gate. It has been my gate since I could lift the bar."\n"I am good for it. Ask anyone."',
      want: "The wardenship, which he has never doubted is his.",
      refuses: "To beg his mother for anything, or to back down in front of his guards.",
      notes: "Commands eighteen gate guards who would follow him further than they would follow the toll book. Dices at the caravan field most nights.",
      privateNotes: "",
    },
    {
      name: "Lucan Pell",
      role: "cast",
      summary: "The warden's steward and clerk. He keeps the toll book and writes every order she gives.",
      look: "Forties, narrow, ink on two fingers of his right hand. Clean cuffs in a town where nobody's are.",
      voice: "Soft, precise and helpful. He answers the question behind the one that was asked, and he remembers figures to the penny.",
      sampleLines:
        '"The warden is resting. Tell me, and she will know it within the hour."\n"Forty carts at the new rate is a hundred and sixty marks. I did not set the rate. I only add it up."\n"Everything in this town is written down somewhere. Usually by me."',
      want: "To still be standing in the toll house when the wardenship changes hands, whoever's hands they are.",
      refuses: "To be hurried, or to let anyone else carry the toll book.",
      notes: "Nobody sees the warden without passing him. He cannot ride and has never been further than the lowland road's first inn.",
      privateNotes: "",
    },
    {
      name: "Ottoline Reave",
      role: "cast",
      summary: "Master of the last caravan of the year: forty carts of grain and salt bound over the Shear.",
      look: "Fifty, weathered, a fur-collared coat cut for riding. A tally-stick on a cord round her neck that she notches with her thumbnail.",
      voice: "Flat and fast, a trader's voice. She names a price in her first breath and the insult in her second.",
      sampleLines:
        '"I cut the guard because the guard was eating my margin. It was not about you."\n"Double toll. In October. Tell your warden I have crossed this pass since before her clerk could count."\n"Every day I sit in that field costs me eleven marks. Somebody is going to pay it."',
      want: "To take all forty carts over the Shear this week, and to collect what she is owed before she goes.",
      refuses: "To pay the doubled toll, or to winter in Greywether.",
      notes: "Her caravan is camped on the caravan field outside the south wall. She employs sixty drovers and now only eight guards.",
      privateNotes: "",
    },
    {
      name: "Sister Bryony Marsh",
      role: "cast",
      summary: "Keeper of the Lamp, the chapel beacon that brings travellers down the Shear at night.",
      look: "Late fifties, small, soot to the elbows. Grey habit kilted up for the tower stairs. The red-rimmed eyes of someone who is not sleeping.",
      voice: "Kind, distracted and careful. She will not tell a flat lie, so she answers a hard question with a true thing about something else.",
      sampleLines:
        '"The Lamp is lit. That is all anyone needs from me, and it is lit."\n"Sit by the stove. You can tell me what you came for when your hands work."\n"I did not say it was nothing. I said the glazier has been sent for."',
      want: "To learn why the Lamp is failing before the town sees it fail.",
      refuses: "To let the Lamp go dark while she can climb the stair, or to say something she knows is false.",
      notes: "The Lamp has burned without oil for two hundred years. Since the start of October it has guttered on three nights. She keeps the chapel's daybook and the town's wills.",
      privateNotes: "",
    },
    {
      name: "Penn Harrowby",
      role: "cast",
      summary: "A shepherd of the high pasture. He has lost eleven ewes and his nephew has not come down.",
      look: "Fifty-eight, bent like a thorn tree, a sheepskin coat gone black with years. Two dogs that will not leave his heel.",
      voice: "Slow and sparing, fells speech. He says a thing once. Ask him again and he looks at you until you stop.",
      sampleLines:
        '"Folded. Like a wife folds washing. You tell me what wolf does that."\n"I will go up in the light. Not after."\n"Wat is a good lad. Was. Is. I do not know which to say."',
      want: "His nephew Wat found, alive or not.",
      refuses: "To go above the snowline after dark, or to say all of what he saw up there.",
      notes: "Winters his flock at the low fold under the east wall. His nephew Wat, seventeen, was minding the last of the flock on the high pasture and has been missing for a week.",
      privateNotes: "",
    },
    {
      name: "Nan Coyle",
      role: "cast",
      summary: "Hedge-witch and midwife, in a cottage outside the east wall. Half the town owes her and none of it will say so.",
      look: "Forty or sixty, hard to say. Strong hands, a man's boots, hair tied in a rag. Bundles drying from every beam.",
      voice: "Blunt, amused and unhurried. She makes people ask twice, and names her price before she says yes.",
      sampleLines:
        '"A charm costs a shilling. A charm that works costs more, and you will not like what in."\n"They took the stones for sheepfolds. Then they are surprised about the sheep."\n"I do not go in the chapel. Ask the Sister why. She knows."',
      want: "To be left alone, and for the town to stop carrying off the stones of the Wethers.",
      refuses: "To work for nothing, or to set foot inside the Chapel of the Lamp.",
      notes: "She knows the old names for what is in the fells and uses them sparingly. She brews the warden a draught every week.",
      privateNotes: "",
    },
  ],
  places: [
    {
      name: "The Shear Gate",
      description:
        "Greywether's north gate, where the pass road leaves the town: two squat towers, a portcullis and a bar it takes two guards to lift. Every cart stops here to be counted and to pay.",
      area: "Greywether",
    },
    {
      name: "The toll house",
      description:
        "A stone house built into the wall beside the Shear Gate. The counting room and the locked desk are downstairs, the warden's rooms above, the steward's room over the stair.",
      area: "Greywether",
    },
    {
      name: "The Fleece",
      description:
        "The town's one inn, on the market square. A long common room with a fire at each end, wool factors at one and drovers at the other. Rooms upstairs by the night.",
      area: "Greywether",
    },
    {
      name: "The Chapel of the Lamp",
      description:
        "A plain chapel with a tall lantern tower on the town's highest ground. The Lamp at its top can be seen from the pass. The sacristy holds the daybook and a chest of the town's papers.",
      area: "Greywether",
    },
    {
      name: "The caravan field",
      description:
        "Trampled common land outside the south wall where caravans wait their turn at the gate. Forty carts are drawn up in a ring, with cook-fires and a dicing tent that never closes.",
      area: "Greywether",
    },
    {
      name: "The low fold",
      description:
        "Penn Harrowby's winter fold and cottage, under the east wall. Drystone pens, a lambing shed and a door that faces the fells.",
      area: "Greywether",
    },
    {
      name: "Nan Coyle's cottage",
      description: "One room and a stillroom outside the east wall, past the low fold. A garden gone to seed on purpose.",
      area: "Greywether",
    },
    {
      name: "The Shear",
      description:
        "The pass road, cut into the mountainside above the town: a day and a half to the top on foot, with stone markers every mile. A rockfall above the second marker has only just been cleared.",
      area: "The Tallfells",
    },
    {
      name: "The high pasture",
      description:
        "Summer grazing two hours' climb above the town, off the pass road. Short turf, wind, and a shepherd's hut with its door on the lee side.",
      area: "The Tallfells",
    },
    {
      name: "The Wethers",
      description:
        "A ring of grey standing stones on the high pasture, each about the size of a sheep lying down. There were once many more. The gaps show where stones were carted off for walls.",
      area: "The Tallfells",
    },
    {
      name: "The lowland road",
      description: "The cart road south from Greywether through the wool villages, four days to Aldmere.",
      area: "The lowlands",
    },
    {
      name: "Aldmere",
      description: "The Duke's city in the lowlands, on the river. Greywether's grain, law and bad news all come from here.",
      area: "The lowlands",
    },
  ],
  suggested: {
    title: "Before the snow",
    playerName: "Wren Aldous",
    scene: { place: "The Fleece, common room", storyTime: "0412-10-21T17:30", weather: "Sleet, the first of the year" },
    castNames: ["Ottoline Reave", "Aldric Dunmore"],
    opening:
      "Wren was paid off at the gate this morning. Now, at the Fleece, Ottoline Reave has a new offer to make, and the warden's son wants a word before Wren takes it.",
  },
  happened: [
    {
      what: "Duke Rainald of Aldmere declared war on the river lords and began to press men and carts for it",
      who: "Duke Rainald of Aldmere",
      where: "Aldmere",
      when: "0412-09-20T12:00",
      size: "big",
      seen: "open",
      wide: true,
      cause: "A quarrel over the river tolls that neither side would take to the King.",
    },
    {
      what: "The Lamp of the chapel guttered for most of a night, for the first time anyone living can remember",
      who: "Sister Bryony Marsh",
      where: "The Chapel of the Lamp",
      when: "0412-10-01T22:00",
      size: "small",
      seen: "open",
      wide: false,
      cause: "",
    },
    {
      what: "A rockfall closed the Shear above the second marker, and the warden's road crew began to clear it",
      who: "The warden's road crew",
      where: "The Shear",
      when: "0412-10-03T06:00",
      size: "small",
      seen: "open",
      wide: false,
      cause: "",
    },
  ],
  plots: [
    {
      title: "The wardenship",
      who: "Lucan Pell, the warden's steward",
      wants: "The gate of Greywether in the hands of a stranger who will need him, before the warden can name anyone else.",
      where: "The toll house",
      starts: "0412-10-10T09:00",
      steps: [
        {
          what: "Lucan Pell sent a sealed letter down the lowland road with a wool factor, addressed to the King's chancery",
          who: "",
          where: "",
          afterDays: 0,
          size: "small",
          seen: "witnessed",
          wide: false,
        },
        {
          what: "The toll at the Shear Gate was doubled for every cart crossing before the snow, by an order in the warden's name",
          who: "",
          where: "The Shear Gate",
          afterDays: 8,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "A King's Rider arrived at Greywether with six men-at-arms and a writ to examine the toll book",
          who: "A King's Rider",
          where: "The Shear Gate",
          afterDays: 5,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "Hesper Dunmore was set aside as toll-warden by the King's writ. The gate keys passed to the King's Rider, with Lucan Pell named as his deputy",
          who: "Hesper Dunmore",
          where: "",
          afterDays: 4,
          size: "big",
          seen: "open",
          wide: false,
        },
      ],
    },
    {
      title: "The last caravan",
      who: "Ottoline Reave, the caravan master",
      wants: "All forty carts over the Shear before the first snow, at the old toll or at none.",
      where: "The caravan field",
      starts: "0412-10-12T15:00",
      steps: [
        {
          what: "Ottoline Reave's caravan of forty carts of grain and salt made camp on the caravan field to wait for the pass road to be cleared",
          who: "",
          where: "",
          afterDays: 0,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "Ottoline Reave refused the doubled toll and closed her grain carts to the town's buyers. Bread in Greywether went up by half",
          who: "",
          where: "",
          afterDays: 7,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "Ottoline Reave called in Aldric Dunmore's dicing debt of sixty marks, out loud, in front of the whole common room",
          who: "",
          where: "The Fleece",
          afterDays: 4,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "Ottoline Reave's caravan forced the Shear Gate at dawn without paying. Two gate guards were hurt, and the carts started up the pass",
          who: "",
          where: "The Shear Gate",
          afterDays: 5,
          size: "small",
          seen: "open",
          wide: false,
        },
      ],
    },
    {
      title: "The folded fleeces",
      who: "What lies under the Wethers, which the fells folk call the Grey Shepherd",
      wants: "One living thing for every stone carried off from its ring. It has been owed for a long time and has begun to collect.",
      where: "The high pasture",
      starts: "0412-10-05T03:00",
      steps: [
        {
          what: "Eleven of Penn Harrowby's ewes were gone from the high pasture in one night. Their fleeces were found folded on the stones of the Wethers",
          who: "Penn Harrowby",
          where: "",
          afterDays: 0,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "Wat Harrowby, Penn Harrowby's nephew, did not come down from the high pasture. His coat was found folded on a stone of the Wethers",
          who: "Wat Harrowby",
          where: "",
          afterDays: 9,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "The dogs at the low fold were found dead at first light with no mark on them, and a folded fleece lay on top of the east wall",
          who: "Penn Harrowby",
          where: "The low fold",
          afterDays: 8,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "Penn Harrowby was taken from his own door in the night. His boots stood side by side on the step, with his coat folded on them",
          who: "Penn Harrowby",
          where: "The low fold",
          afterDays: 4,
          size: "big",
          seen: "open",
          wide: false,
        },
        {
          what: "The Lamp of the chapel went dark for the first time in two hundred years, on the night of the first snow",
          who: "Sister Bryony Marsh",
          where: "The Chapel of the Lamp",
          afterDays: 6,
          size: "small",
          seen: "open",
          wide: false,
        },
      ],
    },
    {
      title: "The Duke's levy",
      who: "Duke Rainald of Aldmere",
      wants: "Every able body and every cart in the lowlands for his war with the river lords.",
      where: "The lowland road",
      starts: "0412-10-16T08:00",
      steps: [
        {
          what: "The Duke's press-gangs reached the wool villages below Greywether and took every third man and every sound cart",
          who: "",
          where: "",
          afterDays: 0,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "Deserters from the Duke's levy came up the lowland road and made a camp in the woods below Greywether, hungry and armed",
          who: "Deserters from the Duke's levy",
          where: "",
          afterDays: 9,
          size: "small",
          seen: "open",
          wide: false,
        },
        {
          what: "The lowland road was closed by the Duke's order. No grain will come up to Greywether before spring",
          who: "",
          where: "",
          afterDays: 8,
          size: "small",
          seen: "open",
          wide: true,
        },
      ],
    },
  ],
  talk: [
    {
      about: "why the toll at the gate was doubled",
      text: "The warden doubled the toll to fill her own chest while she still can.",
      truth: "Lucan Pell wrote the order in her name. She signed nothing and has not been told.",
      source: "Lucan Pell",
      sourceKnows: true,
      heardBy: ["Ottoline Reave", "Aldric Dunmore"],
    },
    {
      about: "what is taking the sheep on the high pasture",
      text: "It is wolves come down early, and the folded fleeces are some shepherd's boy playing the fool.",
      truth: "No wolf folds a fleece. What lies under the Wethers is taking a life for every stone that was carried off.",
      source: null,
      sourceKnows: false,
      heardBy: ["Aldric Dunmore", "Hesper Dunmore", "Ottoline Reave"],
    },
    {
      about: "how the warden is",
      text: "Hesper Dunmore has her winter cough, the same as every year, and is keeping to the fire.",
      truth: "She is dying, and does not expect to see the spring.",
      source: "Hesper Dunmore",
      sourceKnows: true,
      heardBy: ["Lucan Pell", "Sister Bryony Marsh"],
    },
    {
      about: "where Wat Harrowby went",
      text: "Wat Harrowby ran off down the lowland road to keep out of the Duke's levy, and left his coat so they would think him dead.",
      truth: "He never left the high pasture.",
      source: null,
      sourceKnows: false,
      heardBy: ["Ottoline Reave", "Lucan Pell"],
    },
  ],
  hidden: [
    {
      who: "Lucan Pell",
      skill: "skilled",
      covers: [
        {
          matter: "the doubled toll and the letter he sent down the lowland road",
          truth:
            "He has skimmed the toll for six years, doubled it in the warden's name to hide the gap, and written to the King's chancery offering the gate to a royal appointee if he is kept on as deputy.",
          because: "If it comes out before the King's Rider arrives he hangs. After, nobody in Greywether can touch him.",
          story:
            "The warden ordered the toll doubled to pay for clearing the rockfall, and the letter was the yearly account, sent early because of the snow.",
          admits: "That he wrote the order out himself, as he writes everything, on her word.",
          clues: [
            {
              what: "The toll book is in two inks: each day's takings in one, and the week's totals, always a little lower, in another.",
              where: "The toll house, in the locked desk",
              innocent: "A clerk copies the fair totals at the week's end. Every counting-house does it.",
              proof: false,
            },
            {
              what: "The wool factor who carried the letter says he was paid in toll silver, still stamped with the gate mark.",
              where: "Word from the lowland road",
              innocent: "The steward pays every carrier out of the toll chest.",
              proof: false,
              comes: true,
            },
            {
              what: "A copy of his letter to the chancery, kept in case he was cheated.",
              where: "Lucan Pell's room over the stair in the toll house, sewn into the lining of his travelling cloak",
              innocent: "",
              proof: true,
              holds:
                "The letter is in Lucan Pell's hand. It tells the King's chancery that the warden of Greywether is dying and her son is a gambler, offers the gate and its toll to whoever the King sends, and asks one thing in return: that Lucan Pell be named deputy.",
            },
          ],
        },
      ],
    },
    {
      who: "Hesper Dunmore",
      skill: "ordinary",
      covers: [
        {
          matter: "her health",
          truth: "She has a wasting in the lungs and does not expect to live until spring.",
          because: "The day the town knows, the wardenship is fought over while she still holds it.",
          story: "A winter cough. She has had one every year since she was forty, and it has not killed her yet.",
          admits: "That she tires sooner than she did.",
          clues: [
            {
              what: "Cloths spotted with blood, burned each morning in the counting-room hearth.",
              where: "The toll house, at the hearth before dawn",
              innocent: "A nosebleed in the dry cold.",
              proof: false,
            },
            {
              what: "Nan Coyle brews the warden a poppy draught every week and will not say what for.",
              where: "Nan Coyle's cottage",
              innocent: "Half the town buys something from Nan to help it sleep.",
              proof: false,
            },
            {
              what: "The warden's will, witnessed and dated this month.",
              where: "The Chapel of the Lamp, in the sacristy chest",
              innocent: "",
              proof: true,
              holds:
                "The will is nine days old. It names no heir to the gate. It leaves the keys to whoever the town will follow, and asks that she be buried before the snow, if that can be managed.",
            },
          ],
        },
      ],
    },
    {
      who: "Sister Bryony Marsh",
      skill: "clumsy",
      covers: [
        {
          matter: "why the Lamp gutters",
          truth:
            "The Lamp burns on the same old binding as the ring of the Wethers, and every stone taken from the ring dims it. Nine years ago she had the chapel's east wall mended with three of those stones.",
          because: "The chapel would lose the town's trust, and she her keeping of the Lamp.",
          story: "The wind finds a new crack in the lantern glass every autumn. The glazier has been sent for.",
          admits: "That it has never guttered as badly as this.",
          clues: [
            {
              what: "Three stones low in the chapel's east wall are a different grey from the rest, and cold to the hand in any weather.",
              where: "The Chapel of the Lamp, the east wall",
              innocent: "Old walls are mended with whatever stone is to hand.",
              proof: false,
            },
            {
              what: "The chapel's daybook records the mending of the east wall: who carted the stones, and where from.",
              where: "The Chapel of the Lamp, in the sacristy chest",
              innocent: "",
              proof: true,
              holds:
                "The entry is nine years old and in Sister Bryony's own hand: three stones from the old ring on the high pasture, bought of Penn Harrowby, by her leave, for the east wall. In the margin, smaller and in darker ink: the Lamp burned low this night.",
            },
          ],
        },
      ],
    },
  ],
  knives: [
    { who: "Aldric Dunmore", text: "Owes Ottoline Reave sixty marks lost at dice, and has pledged his mother's signet ring against it without her knowing." },
    { who: "Aldric Dunmore", text: "Was dicing at the caravan field, not at his post on the Shear Gate, on the night Wat Harrowby went missing." },
    { who: "Hesper Dunmore", text: "Twenty years ago she hanged a man for toll-breaking on Lucan Pell's reading of the book. The man's daughter is Nan Coyle." },
    { who: "Ottoline Reave", text: "Three of her forty carts carry grain under the Duke's own stamp, bought from a quartermaster who had no right to sell it." },
    { who: "Nan Coyle", text: "Sells a charm against the thing on the high pasture, a shilling each, that she knows does nothing." },
    {
      who: "Penn Harrowby",
      text: "Sold three stones of the Wethers to the chapel's carter nine years ago, for the price of a ram.",
      kept: "Nine years ago he came into the price of a ram that no ewe of his paid for, and he has never said how.",
    },
    { who: "Sister Bryony Marsh", text: "Has not slept a whole night since the Lamp first guttered, and has begun to doze at the top of the tower stair." },
    { who: "Lucan Pell", text: "Cannot ride. If he has to leave Greywether in a hurry, he leaves on foot." },
    { who: "Wren Aldous", text: "Came in with the caravan. If something goes missing in Greywether, nobody will vouch for a stranger." },
  ],
  cards: [
    { luck: "bad", text: "A cart's axle breaks in the arch of the gate and blocks it for an hour." },
    { luck: "bad", text: "The sleet turns to snow for one night, a week before anyone expected it." },
    { luck: "bad", text: "A loose ram gets into the market square and wrecks a stall." },
    { luck: "bad", text: "Somebody's purse is cut in the press at the gate." },
    { luck: "bad", text: "The well in the square freezes at the rope, and water has to be carried from the beck." },
    { luck: "good", text: "A pedlar comes down the Shear the wrong way, late and alive, with news from the far side." },
    { luck: "good", text: "The cloud breaks for one clear, mild afternoon, and the whole town is out of doors." },
    { luck: "good", text: "A lost ewe turns up at the east wall, unhurt, with a stranger's mark on her ear." },
    { luck: "good", text: "Somebody pays an old debt without being asked, in coin." },
    { luck: "good", text: "The Fleece taps the first barrel of the winter ale and stands the room a round." },
  ],
};
