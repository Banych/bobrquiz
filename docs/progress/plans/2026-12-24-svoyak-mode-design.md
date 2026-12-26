# Svoyak mode: a «Своя игра» game for New Year's Eve

Status: In progress

"Vlad" marks what Vlad decided. "My call" marks what the author filled in; Vlad accepted these
when approving the design on 2026-12-24. "Proposed" marks what the author filled in for the
additions made later that day (more cells, round rules, player cards, two languages). Vlad accepted
them the same evening from a page that showed the main ones, and chose there: each phone picks its
own language, and a player gets one card, not both.

## Why

Vlad hosts a New Year's Eve party on 2026-12-31 for 12 people and wants to run a «Своя игра»
game ("свояк") there: a board of themes and values, phones as buzzers, and above all questions
with audio and video. It must be finished early enough to rehearse. It may stay as a second
mode of bobrquiz afterwards.

The current quiz cannot carry it: everyone answers at once by typing, an answer takes about a
second (median 945 ms in the February load test), concurrent answers can be lost (issue 82),
and phones receive the full quiz, unopened questions included.

## Goals

- 12 players in one room, each on their own phone, play as many rounds as
  the evening allows, then a supergame if the pack has one.
- The buzzer names one winner that the room accepts as fair, on real phones on home Wi-Fi.
- Question clips (audio, video, image) play on the TV without the host leaving the game.
- Vlad can prepare a full game in one evening, with Claude writing the first draft.
- Any mistake by the host is fixed in one or two taps, without stopping the party.

## Non-goals

- **Changing or simplifying the current quiz.** Vlad: after the holiday. No shared code is
  rewritten for this mode; existing helpers (auth, rate limiter, UI primitives) are reused.
- **Remote players** and a remote view of the TV. Vlad: none this time. January.
- **YouTube as a question clip.** January. YouTube on the right answer is in scope.
- **Judging answers by software.** Vlad: the host judges by ear.
- **Teams of several phones.** One phone is one seat; its name may be a person or a pair (Vlad).
- **Cheat-proof buzzing.** A tampered phone could fake its reaction time. Fine among friends;
  must change before any game with prizes.
- **Final visuals.** See "Screens".

## Anti-goals

It has failed, even if it technically works, when:

- people argue about who pressed first and the app has no answer;
- a phone that slept or reloaded loses its seat or score;
- an answer or an unopened question can be seen on the TV or a phone;
- the host has to reload, sign in again or edit data in the middle of a round;
- it was first played end to end at the party.

## Constraints

- Feature freeze on 2026-12-30, after a full rehearsal. 12 players, probably pairs, solo if possible.
- Next.js 16 on Vercel, 4.5 MB request body limit, functions stopped after 10 s, possibly
  several server instances, so nothing about a game lives in server memory.
- Supabase Free: 50 MB per file, 1 GB storage, 5 GB egress a month (from a web search; check
  the project's own settings before relying on them).
- All 12 phones share one IP address. The current join limit is 10 a minute per IP.
- A merge to `master` deploys to production at once. Production migrations are run only when
  Vlad asks for that specific step, and before the merge that needs them.
- Repository rules apply: layers, DTO-first, `.max()` on every array, tests with the code.

## Approaches

All three keep the same game rules and screens.

| | A. Extend the current quiz | B. Separate small game in the same app | C. Separate game, phones talk straight to the TV |
|---|---|---|---|
| Built on | `Quiz`, `Player`, `Answer` and their routes | Own tables, routes and screens; shared sign-in, hosting and UI primitives | As B, but the TV's browser decides the buzzer |
| Buzz | Through today's answer path, which must be rewritten | One small insert, server picks the winner | Fastest, no server step |
| Risk | Breaks the working quiz; inherits its complexity | Some duplication (join, live updates) | The TV tab becomes the only source of truth; a reload loses the round |

**Chosen: B (Vlad).** The working quiz stays untouched, and the new part is small enough to
test in a week. Escape hatch: if the winner regularly takes more than 1 s to appear on the TV,
only the buzzer moves to C's direct messaging.

## The three kinds of device

| Device | Who | Sees | Signed in |
|---|---|---|---|
| TV | Laptop on the TV | Only public state | As the host |
| Remote | The host's own phone or tablet | Everything, including right answers | As the host |
| Phone | Each seat | Public state plus its own seat | No; join code and name |

TV and remote are separate pages. The TV never receives the right answer until it is revealed.

## Rules of the game

### Board and turns

- A game has as many rounds as the host wants (Vlad), each with 1–8 themes of 1–8 cells (my call;
  a usual round is 6 × 5), then optionally a supergame. A technical limit of 20 rounds keeps a
  broken file out (proposed).
- One seat is the **chooser**. They say a cell aloud and the host taps it on the remote.
- First chooser of round 1: the host picks, with a "Random" button. Later rounds: the lowest
  score. A correct answer makes that seat the chooser. Nobody correct: the chooser stays. The
  host can change the chooser at any time. (My calls, except that nobody correct keeps the chooser,
  which was shown to Vlad.)
- The remote has a "Random cell" button for a chooser who cannot decide (Vlad).
- After "Correct" the remote returns to the board by itself after 5 s, unless the answer has a clip
  or a link. "Stay" on the remote stops it (Vlad picked it; 5 s and "Stay" proposed).
- A round ends when every cell is used, or when the host ends it early. Then the full table
  shows until the host starts the next round.

### Normal cell

1. The question appears on the TV, and its clip starts there. Phones show only that a question
   is open.
2. The host taps "Open buzzer" (Vlad: pressing only after the host opens it). If the question has
   a sound or video clip, the buzzer opens by itself when the clip starts on the TV (Vlad). A
   press before the buzzer is open blocks that phone for 2 s.
3. The first press pauses the clip and fixes the winner (see "The buzzer").
4. The host listens and taps:
   - **Correct:** plus the price, the winner becomes the chooser, the answer is shown.
   - **Wrong:** minus the price (Vlad). The buzzer opens again at once for everybody who has not
     yet answered this question, and the clip resumes.
5. **Nobody knows** (a button, or nobody left who may press): the answer is shown.
6. The host returns to the board.

There is no automatic answer timer: the host decides when time is up (my call).

### Special cells

Vlad dropped Аукцион and Без риска on 2026-12-24 and added four cells, then two more the same day (`swap`, `flip`). Every name and rule exists in
English and Russian. Only «Бобр в мешке» is Vlad's wording; the other theme names are proposed.

| `type` | EN / RU | Who answers | Right | Wrong |
|---|---|---|---|---|
| `cat` | Beaver in a Bag / Бобр в мешке | The seat the chooser gives it to, never the chooser; no buzzer | Plus the price; the host can change it first | Minus the price |
| `bonus` | Beaver's Gift / Подарок от бобра | Nobody; the host reads the text and taps "Give points" or "No points" | The cell's points, plus or minus, to the chooser; may be 0 | Not applicable |
| `double` | Double / Двойная цена | Buzzer | Plus double the price | Minus double the price |
| `thief` | Beaver Thief / Бобр-воришка | Buzzer | Plus the price, taken from the leader | Minus the price; the leader is untouched |
| `all` | Everyone Writes / Пишут все | Every seat types an answer on its phone | Plus the price, to each correct seat | Nothing |
| `melt` | Leaky Dam / Плотина течёт | Buzzer; the price falls while the buzzer is open | Plus the price at the moment of the press | Minus that price |
| `swap` | Beaver Swap / Бобр-меняла | Buzzer | May swap scores with any other player instead of taking the price | Minus the price |
| `flip` | Upside Down / Вверх дном | Buzzer | May turn any one player's score from plus to minus or back, their own included, instead of taking the price | Minus the price |

- The type is a surprise: nothing marks it before the cell is opened, on the TV or phones.
  Opening one shows its name and rule full screen. The host then taps "Show question"; for
  Beaver in a Bag, tapping the player's name does the same.
- After a special question the seat that answered correctly chooses next; otherwise, and after
  Beaver's Gift and Everyone Writes, the chooser stays.

Built on 2026-12-26: Double, Beaver Thief, Beaver's Gift, Beaver in a Bag, Leaky Dam, Beaver Swap, Upside
Down, and rounds with No Minus or Random Surprises. Only Everyone Writes still stops a pack as "cannot be played
yet". Decided while building:

- "Show question" is a step of its own for Undo: one tap brings the surprise back.
- The TV gets the question's text, and a clip starts, only after "Show question". A touch during the
  surprise is not an early press.
- A gift without `points` in the pack brings the cell's price. After a gift the board waits for the
  host's tap, as after "Nobody knows".
- Beaver in a Bag: the player who got the question has no time limit and the TV isn't filled with their colour,
  because a clip goes on playing. A wrong answer shows the right one at once. A right one makes them the chooser,
  but not the "last winner" who starts later: nobody pressed. If the host removes that player before the answer,
  the host picks another one, at the cell's own price again.
- Leaky Dam: every screen counts from when it showed the opening, as the phones do for the reaction time, so
  the TV can be a moment ahead of or behind a phone. The winner's own time decides, but never by more than 2.5 s less
  than the server's: a phone that was loaded again counts anew. "Nobody knows" leaves the
  price where it was, and a price never falls below 1.
- No Minus: the rule fills the TV for 3.5 s before the board of the round, and stays in the board's heading. The
  phone says "Wrong, No Minus".
- Beaver Swap and Upside Down: "Correct" opens the choice on the remote only, so "Cancel" there needs no Undo.
  It offers only players whose score would change: no equal scores in a swap, no 0 to turn over. The winner
  chooses next, whatever happened to their score.
- Random Surprises: the TV and the remote tell only how many there are. More of them than
  normal cells in a round is a mistake in the pack ("Too many").

Details, all proposed:

- **Beaver Thief:** the leader is the highest score among the *other* players, so a leader who
  answers correctly takes from second place. Equal scores: the first to join. The leader may go
  below 0. With no other player left, nobody loses anything.
- **Leaky Dam:** the price loses a fifth every 5 s, down to one fifth, counted by the winner's own
  reaction time. After a wrong answer it goes on from where it stopped, never back up.
  Prices are rounded to whole points. A delay for the last winner counts in the reaction time.
- **Everyone Writes:** the host opens and closes writing. The phone saves while typing, so an
  unsent answer counts, as in the supergame. Then the remote lists all answers; those equal to
  the right one, ignoring case and spaces at the ends, are already ticked, and the host corrects the
  ticks and confirms. The TV shows no answer before that.
  - As built (server, 2026-12-26; revisitable): the phone saves about twice a second, so the last half second before
    the close can be lost. Phones show the field, never the question. There is no countdown. The host may tick a
    player without a text, whose phone may have failed. The TV shows how many have written, and all answers once
    they are confirmed; the public view tells only who was right. Undo goes back to the ticks, then to the writing,
    with every text kept.
- **Beaver in a Bag** with only one player left goes to that player.
- **Beaver Swap and Upside Down:** the winner says the name aloud and the host taps it on the remote, or taps
  "Take the price", which is a normal right answer. The TV then shows both scores, or the one, change. Players the host
  removed cannot be picked. One Undo takes it back.
  - The editor and import warn, without blocking, about more than one of each in a pack and about one in the last round.
  - Random Surprises never draws them, because they are too strong to come by chance.
  - Double Me doubles the price, taken or lost, never a swap or a flip, and is spent. Lodge covers the wrong answer.

### Rules for a whole round (Vlad)

Set per round in the pack, and shown on the TV when the round starts.

- **No Minus / Без минуса:** a wrong answer costs nothing, in every kind of cell. A gift with
  negative points still counts, because it is not an answer.
- **Random Surprises / Случайные сюрпризы:** the pack says how many. At "Start" of the game, for
  all rounds at once, the app picks that many normal cells of each such round at random and gives each a random type among all but Beaver's
  Gift, which needs its own text, and Beaver Swap and Upside Down. The remote does not show where they are. Undoing "Start" and
  starting again draws new ones. More surprises than normal cells is a problem in the pack (proposed).

### Player cards (Vlad)

Each player may play **one** of two cards, once per game; playing one gives up the other (Vlad). A
switch in the lobby turns cards off for a game; they are on by default (proposed).

- **Lodge / Хатка** (`shield`): my next wrong answer costs nothing.
- **Double Me / Удвой меня** (`allin`): my next answer counts double, both ways.

Details, all proposed:

- A card is played on the phone while no question is open. The confirmation says that the other card
  is then gone. It cannot be taken back. It takes effect from the next cell opened. The TV shows it beside the name.
- Lodge waits until an answer would really cost points; Double Me is spent by the next judged answer.
  In a No Minus round a wrong answer costs nothing anyway, so Lodge stays and Double Me is spent.
- Double Me doubles the cell's final price, after Double or Leaky Dam. With Beaver Thief the
  leader loses the doubled amount too.
- Cards do not act on Beaver's Gift, Everyone Writes or the supergame. Unused cards are worth
  nothing.
- Playing a card never makes a host's tap out of date, and undoing "open cell" keeps the card armed.

### The last winner starts later (Vlad)

A switch on the remote, off by default (proposed). While it is on, 0.2 s is added to the
reaction of the seat that gave the last correct buzzer answer. The stored time includes it, so the
order, the time gap and the remote's list all agree, and the phone says so.

### Supergame (Vlad: TV rules, everyone plays, low scores get points)

1. Every seat below 500 is raised to 500 (my call: raising to one floor, instead of adding
   points, keeps somebody on −400 from overtaking somebody on 200).
2. Seven themes show (the file may hold 2–10). Seats strike one each, lowest score first,
   cycling if needed, until one is left. They say it aloud and the host taps it.
3. Each seat bids secretly on its phone, from 1 to its score. A seat with no bid when the host
   closes bidding bids 1 (my call).
4. The question shows, with its clip if it has one, and a 60 s countdown. Seats type an
   answer. The host closes answers, early or late; the countdown alone does not. The phone
   saves the text while it is typed, so an unsent answer still counts. Bids and answers can be
   changed until the host closes them. An empty answer is wrong (my calls).
5. The host reveals seats one at a time, lowest score first: typed answer, Correct or Wrong,
   then the bid is added or taken. The TV shows it as one table filling row by row.
6. The final table. Equal scores share a place.

Without a supergame in the file, the game goes from the last round to the final table.

### Fixing mistakes

- **Undo** steps back one host action at a time, all the way to the start of the game,
  including scores, chooser and used cells. Undoing "Wrong" brings back the same winner.
- **Scores:** the host can set any seat's score. This can be undone too.
- **Warm-up:** in the lobby, after the button test, the host can open one warm-up question with the
  real buzzer. It gives no points and returns to the lobby. Its text is built in, in both languages
  (Vlad picked it; the details are proposed).
- **Seats:** rename, remove, or "move to another phone", which lets one new phone take over
  that seat by joining with its name.
- **What Undo leaves alone:** seats that joined, presses, bids and typed answers stay stored.
  Undoing "close bidding" reopens it with the bids in place. Undoing "remove seat" brings the
  seat and its phone back. Undoing "Open buzzer" discards that opening; the next is a new one.
  Joins, presses, bids and answers never make a host's tap out of date (my calls). Two
  exceptions: when a winner is found, or a clip starts on the TV, in the same instant as "Nobody
  knows" or another tap that moves the game on, that tap is refused and the remote shows the news.
- **Undo and a clip (my call):** Undo steps over the clip's start, Play, Pause and "From the start".
  Undoing something done before the clip started, such as a score, closes the buzzer that the clip
  had opened; the host opens it again.
- **Removing a seat that is needed now:** a removed chooser is replaced by the lowest score; a
  removed winner counts as nobody pressing, and the buzzer opens again; a removed Beaver
  in a Bag player sends the host back to choosing one; strikes and reveals move to the next
  seat (my calls).
- **Skip:** end the round, or go straight to the supergame or the final table, at any time.
- **Late arrivals** can join until the supergame starts. They start with the lowest
  score in the game at that moment (Vlad), even a negative one. After that, joining is
  closed except for moving a seat to another phone, and a score cannot be set below 1.

## The buzzer

- Each phone measures its own reaction time, from the moment it shows "Press" to the touch,
  and sends it with the press. Slow Wi-Fi therefore delays a press but does not lose it.
- The server stores every press as one inserted row, never by rewriting a shared record. A seat
  has at most one press per opening of the buzzer, enforced by the database.
- 0.4 s after the first press arrives, the best reaction time among the stored presses wins
  (Vlad: best reaction wins; 0.4 s is my call and must be one constant). Equal times: first to
  arrive.
- The winner is written once, by a conditional update, so parallel requests on several server
  instances agree. Later presses are kept for the remote's list but cannot change the winner.
- A press that arrives after the winner is fixed never wins, even with a better time: reversing
  a name already on the TV is worse. The remote marks it "arrived late", and the phone says
  "Your press arrived too late" instead of comparing times. How often this happens is part of
  the buzzer test (my call).
- The clock starts when the phone learns that the buzzer is open, even while that phone is
  blocked for pressing early. The block therefore costs real time.
- Phones poll every second while a question is open, so one that misses the broadcast is not
  left out for long.
- Implausible times (below 80 ms, or longer than the buzzer has been open) are clamped to the
  nearest plausible value (my call).
- The remote lists every press in order with its time. A losing phone says who was first and
  by how much.
- Lobby check: in the lobby each phone's button lights its seat on the TV, so every phone is
  proven before the game starts (my call).
- Target: the winner is on the TV within 1 s of the first press, 95 times out of 100, with
  12 phones (3–5 real, the rest scripted). This has not been measured; it is the first thing to build and test.
- The buzzer sits behind one replaceable interface. If 95 in 100 take more than 1.5 s, or a
  press is lost, Vlad decides whether to move it to direct messaging (approach C); the winner is
  still saved to the database. That is paid for by cutting import preview and answer links
  (my call).

## Live state

- The database is the only truth. Every host action goes through a pure function in the domain,
  `(state, action) → state`, and is saved with a rising version number; an action based on an
  old version is refused, so a double tap cannot act twice.
- After each change the server broadcasts the **public** state on a channel of the new mode's own.
  Clients also poll every 2–3 s, and that answer always wins, so a missed or forged broadcast
  heals itself.
- There are three views, and a test must prove what each leaves out in every phase:
  - **Public** (broadcast, phones): used cells and prices, scores, chooser, phase, winner.
    No question text, except the supergame question once it is asked.
  - **TV** (own route, checks the owner): public, plus the open question and its clip, and the
    answer once revealed. Also a plain list of the round's clip addresses to load ahead,
    shuffled and not tied to cells. Answer clips may be in it.
  - **Remote** (own route, checks the owner): everything about the open question, answer included.
- No view holds the places of random surprises. No view but the remote's holds unopened
  questions, unopened cell types, unrevealed answers, or bids and typed answers before their reveal. A phone also gets its own seat's bid and answer.
- A seat gets a secret token on joining, kept on the phone, and every seat request needs it.
  Seat ids alone, visible to everybody, grant nothing. A reload restores the seat.
- Phones keep the screen awake where the browser allows it.

## Content

### Pack and game

A **pack** is the content Vlad edits: rounds, themes, cells, supergame. A **game** is one
play of a pack, with its own join code, seats and scores. The rehearsal and the party are two
games from one pack. The game copies the pack at "Start", so later edits do not affect it
(my calls).

Each pack belongs to its host; someone else's pack is "not found", as with quizzes.

### Import format (Vlad: an agreed format Claude can write)

```json
{
  "title": "New Year 2027",
  "rounds": [
    {
      "name": "Round 1",
      "noMinus": true,
      "surprises": 3,
      "themes": [
        {
          "name": "Бобры",
          "cells": [
            { "price": 100, "question": "…", "answer": "…" },
            { "price": 300, "type": "cat", "question": "…", "answer": "…", "note": "for the host only",
              "answerLink": { "url": "https://youtu.be/…", "from": 42, "to": 55 } },
            { "price": 500, "type": "bonus", "question": "Say a toast", "points": 500 }
          ]
        }
      ]
    }
  ],
  "supergame": { "themes": [ { "name": "Озёра", "question": "…", "answer": "…" } ] }
}
```

- `type` is `normal` (default), `cat`, `bonus`, `double`, `thief`, `all`, `melt`, `swap` or `flip`. `noMinus` and
  `surprises` are optional.
- Unknown fields and wrong types are errors, named by place ("Бобры, 300: question is
  missing"). Good cells still import; bad ones open in the grid, marked. A game cannot start
  while a cell is incomplete.
- Importing replaces the pack's content after a confirmation. Uploaded clips are attached in
  the grid, not in the file, and stay in the pack's clip list after a re-import.
- As built (2026-12-25): a pasted pack goes into the editor and is stored by "Save". Wrong JSON is fixed in
  the text; only missing questions and answers are fixed in the grid.
- "Copy prompt" gives a ready text for Claude with the format and the rules. The page reminds
  the host to check the facts.
- **Checked facts (Vlad):** each question has a "checked" tick in the editor, and a list shows the ones
  still unticked. It never blocks a game. A re-import keeps the tick where question and answer did
  not change (proposed).
- **Long questions (Vlad):** the editor warns above 200 characters (proposed), the TV shrinks long text
  to fit, and the preview shows the question as the TV will, to be checked from the sofa.

### Clips on the question

- Images, audio and video. The browser uploads directly to storage with a one-time signed
  address, given out only after the owner check, because of the 4.5 MB body limit. After the
  upload the server checks size and type from the file's bytes, and deletes a bad file.
- Own bucket, public read, no write policy. This extends the storage decision ADR-028 (writes
  only through the server) and needs a new ADR.
- My calls: MP4, WebM, MP3, M4A and the image types already allowed; 25 MB a file; 400 MB a
  host. File names are random. Deleting a pack deletes its clips.
- **Trimming (Vlad):** an uploaded sound or video has optional start and end seconds, on the question and on
  the answer. The file itself is not cut.
- The TV loads the round's clips ahead, so opening a cell does not wait. Clips play only on the TV.
- The remote has Play, Pause and From the start for the open clip. After a TV reload the clip
  waits, paused, and the TV asks for "Start the show" again. If a clip fails, the TV says so
  and the question goes on without it (my calls).
- On the TV (my calls, approved by Vlad on 2026-12-25): the clip stays in its place while somebody answers, and
  the player's colour fills in around it. The TV pauses a clip that was open when it was loaded, so a second TV
  opened in the middle of a clip pauses the first. The tone for an open buzzer is left out when the clip opens
  it, and an answer's clip waits a second for the sound of a right answer. A clip that cannot play does not open the
  buzzer: the host does. "From the start" tries it again. Undoing something done before Pause, such as a score,
  brings the clip back as it was then, so it may play again.
- The editor has a preview that plays the clip as the TV will.

### Link on the right answer (Vlad)

- YouTube plays on the TV from `from` to `to`; a direct image link shows the image; any other
  `https` link is an "Open" button on the TV that opens a new tab, because many sites refuse to
  be shown inside another page.
- An uploaded clip may be used on the answer as well (my call).
- "Test link" in the editor shows what the TV will do. If it fails during a game, the text answer is
  still shown.
- As built (2026-12-25; revisitable): a clip on the answer takes the place of the link. A video starts 1 s after the
  answer, without keys on the remote, and from the start again after a TV reload; "Back to the board" ends it. A
  start time inside the link (`t=42`) counts when no start is set. A picture that does not load becomes the "Open"
  button. YouTube may show an ad first. The prompt does not ask for links, because an AI could invent them.

## Screens

Vlad picked from rough layouts on 2026-12-24. **These settle what is on each screen and how
it flows, not how it looks.** Colours, type, spacing, motion and sound come from a separate
visual design pass with the design skills, once the buzzer works. That pass may rearrange a
screen but not drop its content without asking.

| Screen | Picked |
|---|---|
| TV: lobby | Large code and QR; names appear as people join |
| TV: board | Board with all seats ranked in a list at the side |
| TV: question, someone pressed | Question stays; a bar names the winner, and a strip with every score lights them up |
| TV: clip question | Clip large, text below |
| TV: right answer | Clip large with the answer in a bar; without a clip the answer fills the screen |
| TV: special cell | Full-screen surprise with the rule |
| TV: between rounds | Full table |
| TV: striking themes | List; struck themes stay, crossed out |
| TV: supergame reveal | One table, row by row |
| TV: winner | Podium of three, and everyone else below |
| Phone: joining | Code and a typed name |
| Phone: buzzer | Almost the whole screen is the button; no question text |
| Phone: cannot press | A word and the reason ("Миша was first, 0.12 s faster") |
| Phone: supergame bid | −50, +50, Half, All in |
| Remote: choosing | Small copy of the board, with Undo, Scores, End round |
| Remote: judging | Right answer, order of presses, Wrong and Correct, Undo |
| Remote: Beaver in a Bag | Names and a price stepper |
| Editor | Grid of the round with a side panel for one cell |
| Import | Paste, then a board preview with bad cells in red |

- The TV begins with "Start the show" and a test sound, because browsers block sound until a click.
- **English and Russian (Vlad, 2026-12-24; replaces "every screen is in English").** Every text of this
  mode comes from one dictionary, and a missing translation fails the type check. Pack content stays
  as written. **Each phone chooses its own language (Vlad)**, and the TV has one of its own. A phone,
  the remote included, starts in its browser's language, has an EN / RU switch on every screen, and remembers the
  choice. The TV's language is chosen when the game is created and can be changed from the remote. The
  host's lists and the editor work like a phone.
- The host's game list has large "TV" and "Remote" buttons, so both devices can be signed in the day
  before (Vlad). The remote opens on any device where the host is signed in, which covers a dead
  phone; the rehearsal tries it.
- **One door (Vlad):** a four-character code typed on the quiz's `/join` page goes on to this mode, with the name.
  Quiz codes always start with `JOIN-`, so nothing that works today changes.

### The look (approved by Vlad on 2026-12-25)

The approved page is `assets/2026-12-25-svoyak-pine.html`: every screen, the motion and the sounds, to
be opened in a browser. What it settles:

- **Pine:** a dark green background with white text. Font: Onest, which has Cyrillic.
- **Each player has a soft colour** all game long, chosen by join order. The server counts removed seats
  too, so nobody's colour moves. After 12 players the colours repeat; the name always stands beside it.
- **Thick keys:** an unplayed cell is a raised key, and a played one stays pushed in. The phone's buzzer is
  one round key in the player's colour.
- **The first press floods the TV** with that player's colour and name. After a right answer the colour
  stays while the answer shows; after a wrong one it drains away.
- **Sounds:** the set "Soft notes".

Rules of the author, revisitable: motion never delays the buzzer or the winner's name; an undo is not
animated; with reduced motion the changes are simple; a TV reloaded while an answer shows is plain pine; the small QR
beside the scores stays; the app's own beaver replaces the page's sketch; a tap anywhere around the round
button counts.

Applied in two PRs: first the TV, the phones and the join page, then the remote, the editor and the
lists. Clips, special cells, cards and the supergame are drawn on the page and come with their own steps.

### Pictures (optional, late)

Vlad may want generated pictures. They come after the look is chosen and before the rehearsal.
Proposed places: the full-screen surprise of each special cell, the two cards, the lobby, between
rounds, the supergame, the winner, and the phone's waiting screen. No text inside a picture, every
screen works without its picture, and files stay small. How to make them is not decided.

## Security

- Host routes: signed in and owner, checked inside each route, like the quiz routes. The new
  host pages are added to `src/proxy.ts`.
- Seat routes: the seat token. Names and typed answers are trimmed and capped like today's.
- Join: a higher limit per IP for this mode, enough for 12 phones plus retries, and a cap of 30
  seats a game. Press, bid and answer limits are per seat, not per IP.
- Tables are closed to the browser's Supabase key; everything goes through the server.
- Until after the party only Vlad's account can create packs. Any host may sign up today, and
  three hosts at 400 MB would fill the shared 1 GB. Opening the mode to everybody is a later
  decision that needs a total storage cap (my call).
- Links: `https` only; opened without access to the game's tab.
- `security-reviewer` runs on every PR of this work that adds a route, storage or a table.

## Order of work

The buzzer is built first inside step 1, against a fixed test board, before import and undo.
It is tested with 12 scripted phones and 3–5 real ones on December 26 or 27, on production
(Vlad), because timings from a local server do not carry over.
All table changes are part of step 1, so production is migrated once, and only
when Vlad asks for it (my call). The rehearsal also runs on production.

Each step is its own PR, deployed but not linked from the menus until the rehearsal. Reordered on
2026-12-24, after the additions: clips come before special cells, because the party is about them and
Vlad needs the editor to prepare the pack.

| # | Step | Target | Done when |
|---|---|---|---|
| 1 | Board, join, buzzer, judging, undo, two languages | Dec 25 | The 12-phone script passes on production |
| | Phone test with 3–5 real phones | Dec 26 | The room agrees with the buzzer |
| 2 | Pack from pasted JSON, fixing seats and scores, late start, warm-up, one door | Dec 26 | A two-round game from a pasted pack |
| 3 | Visual design pass; Vlad picks a direction | Dec 27 | The board and buzzer have their final look |
| 4 | Editor grid, clips with trimming, checked ticks, answer links | Dec 27 | A pack with an audio, a video and a YouTube answer plays on the TV |
| 5 | Special cells, No Minus, Random Surprises | Dec 28 | Each type is played, right and wrong |
| 6 | Typing: Everyone Writes, supergame, final table | Dec 28 | Played with a tie, a negative score and a missing bid |
| 7 | Player cards | Dec 29 | Both cards played on each kind of cell |
| 7a | English and Russian for the whole interface (Vlad, 2026-12-26) | Dec 29 | Every svoyak screen, message, error, page title and screen-reader label exists in both languages, was read through in both on a phone, the remote, the TV and in the editor, and nothing is cut off in the longer one |
| | Pictures, if wanted | Dec 29 | |
| 8 | Full rehearsal with the real pack, fixes, menu link | Dec 30 | A whole game without touching the database |

Vlad wants all of it before the party, so nothing is cut without asking. If time runs short, this is the
order to propose: pictures, import preview (keep the error list), answer links, visual polish beyond
board and buzzer, Beaver Swap and Upside Down, player cards, Random Surprises, Leaky Dam, supergame together with Everyone Writes. Never
cut: buzzer test, undo, question clips, rehearsal.

This work is outside the current milestone, "Anyone can host". Vlad made an exception on
2026-12-24: that milestone is paused until after the party.

## Left to the builder

Table and route names, how state and undo history are stored (within "Live state"), component
structure, the exact broadcast call, polling interval, rate-limit numbers, code format, and
all wording not quoted here.
