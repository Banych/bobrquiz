# Svoyak buzzer: from the first press to the winner on the TV (2026-12-24)

**Status:** measured locally and on production with scripted phones. One real
phone played a game on production without trouble (2026-12-25, no numbers taken). Vlad then tested the buzzer with
two phones, a laptop as the TV and an iPad as the remote, and it worked well (reported 2026-12-26, no numbers
taken). More phones at once are left to the rehearsal.

**Ran:** branch `feat/svoyak-buzzer`, `yarn build && yarn start` (Next.js 16.4.6, Node 24.18.1) with
`DATABASE_POOL_MAX=10`, CachyOS at home, the dev Supabase project (`eu-west-1`). One database round
trip from there takes 47 ms.

**Target** (spec, "The buzzer"): 95 of 100 winners on the TV within 1 s, with 12 phones. Above 1.5 s,
or with a lost press, direct messaging replaces the broadcast.

## Result: the target is met locally, nothing was lost

| | 12 scripted phones | 3 phones in real browsers |
|---|---|---|
| Openings, each with a winner | 30 | 27 |
| Median | 806 ms | 810 ms |
| P95 | 828 ms | 824 ms |
| Maximum | 864 ms | 992 ms |
| Presses sent, without an answer | 345, 0 | 54, 0 |
| Wrong winners | 0 | not checked |
| Late presses | 28 | 1 |

- Of every result, 450 ms is the wait for other presses (400 ms window, 50 ms grace).
- Four times as many phones did not make it slower.
- All 28 late presses were sent more than 400 ms after the first, which cannot win by the rule. An
  earlier run the same day gave 799 / 826 / 830 ms, with 2 of 345 presses sent in time but late, and
  neither was faster than the winner.
- **The first touch in the room need not win.** Each phone counts from the moment its own button lit
  up. In 18 openings three browsers on one computer saw it 3–125 ms apart, and the winner was the
  best reaction every time.
- The script is `yarn svoyak:buzz-test` (`tests/load/README.md`). It ends at the winner's arrival, the
  browser round at the painted name.

## Production: the target is met

bobrquiz.com after the merge of PR 187 (functions in `dub1`, `DATABASE_POOL_MAX` not set, so 2),
12 scripted phones at home, the remote played in Chrome.

| | Clean run, 12 scripted phones | First run, with 2 real phones added |
|---|---|---|
| Openings, each with a winner | 20 | 10 (the round ended) |
| Median | 577 ms | 620 ms |
| P95 | 605 ms | 868 ms |
| Maximum | 663 ms | 868 ms |
| Presses sent, without an answer | 221, 0 | 110, 0 |
| Wrong winners | 0 | 0 |
| Late, of them sent within 400 ms of the first | 23, 4 (2%) | 27, 15 (14%) |

- **Only the clean run counts.** The script does not see when a real phone presses, so with real phones
  in the game it measures from the wrong first press. That probably explains the 15 late presses.
- **The board has 9 cells:** 20 openings need two wrong answers in most cells.
- **Taps on the remote** (40 requests, clean run): 171 ms median, 350 ms P95, 393 ms max. No tap reached
  500 ms, so cutting queries per tap stays off, and the pool stays at 2.

## The host's taps, and the server's region

| Measurement (dev database, from home, 8 questions) | Result |
|---|---|
| Tap on the remote → answer | 538 ms median |
| Tap on the remote → TV | 691 ms median, 1187 ms max |

A tap makes several database round trips one after another, so the distance to the database decides.
`x-vercel-id` on bobrquiz.com showed that production functions ran in `iad1` (Washington), with the
database in `eu-west-1` (Ireland).

**Decision (Vlad):** `regions: ["dub1"]` in `vercel.json`, for the whole site. Cutting queries per tap
was put off on the premise that a round trip inside Dublin takes a few ms; a tap above 500 ms in the
production run reopens it. None did (above).
