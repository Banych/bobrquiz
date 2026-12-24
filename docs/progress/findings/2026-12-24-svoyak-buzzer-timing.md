# Svoyak buzzer: from the first press to the winner on the TV (2026-12-24)

**Status:** measured locally. The production run follows the merge and is added here.

**Ran:** branch `feat/svoyak-buzzer`, `yarn build && yarn start` (Next.js 16.4.6, Node 24.18.1) with
`DATABASE_POOL_MAX=10`, CachyOS at home, the dev Supabase project (`eu-west-1`). One database round
trip from there takes 47 ms.

**Target** (spec, "The buzzer"): 95 of 100 winners on the TV within 1 s, with 12 phones. Above 1.5 s,
or with a lost press, direct messaging replaces the broadcast.

## Result: the target is met locally, nothing was lost

| | 12 scripted phones | 3 phones in real browsers |
|---|---|---|
| Openings, each with a winner | 30 | 27 |
| Median | 799 ms | 799 ms |
| P95 | 826 ms | 864 ms |
| Maximum | 830 ms | 1028 ms |
| Presses sent, without an answer | 345, 0 | 54, 0 |
| Wrong winners | 0 | not checked |
| Late presses | 42 | 1 |

- Of every result, 450 ms is the wait for other presses (400 ms window, 50 ms grace).
- Four times as many phones did not make it slower.
- Late presses: 40 of the 42 were pressed more than 400 ms after the first, which cannot win by the
  rule. 2 of 345 were sent in time and arrived late; none of the 42 was faster than the winner.
- The script is `yarn svoyak:buzz-test` (`tests/load/README.md`). It ends at the winner's arrival, the
  browser round at the painted name.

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
production run reopens it.
