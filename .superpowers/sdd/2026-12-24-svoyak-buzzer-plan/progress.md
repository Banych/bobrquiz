# SDD ledger — plan: docs/progress/plans/2026-12-24-svoyak-buzzer-plan.md
Pre-flight: T2 state/pack -> T3 service/repo: types match. T3 GameRecord/SeatRecord/Press -> T4 views: match. T4 views -> T5 routes, T6 hooks: match. T3 saveState.content -> T8 start: match.
Ruling: work in the main checkout on feat/svoyak-buzzer, no worktree — no other session is using it, and Turbopack needs its own node_modules in a worktree — cost: none if the checkout stays ours
Task 2: complete (commits 7495838..2ccb8a8, tests: yarn -s test:run src/tests/domain/svoyak →    Duration  153ms (transform 58ms, setup 0ms, import 82ms, tests 15ms, environment 0ms))
Task 1: complete (commit 7495838, migrate dev applied on Quiz-game-dev; advisors: RLS on for all 7 tables, same notices as the existing tables)
Ruling: from Task 3 on, separate agents build and review each task (Vlad's choice 2026-12-24); Tasks 1-2 were built inline and get the same task review now — cost: none
Ruling: the dev server may be started by the session itself (user, 2026-12-24); check port 3000 is free first, stop only the one we started, set DATABASE_POOL_MAX=10 and SESSION_JOIN_RATE_LIMIT=100 as CLAUDE.md says — cost: none
Tasks 1-2 review: APPROVED (62cde33..2ccb8a8), 0 Critical/Important; reviewer re-ran 45/45 and walked 54952 states with no stuck one
Task 2: minor (deferred): refusal tests accept any error, assert the messages
Task 2: minor (deferred): no tests for removing a non-winner while judging, removing the winner when all answered, late join mid-question, everyone removed
Task 2: minor (deferred): immutability tested only for judge(false); deep-freeze in play()
Task 1: minor (deferred): no index led by seatId/packId on presses, entries, games; add if the mode opens to everyone
Carry to T4/T6: chooser can be null during play (everyone removed); views and remote must handle it
Task 3: built (2ccb8a8..293e047), 1038 passed; fix round 1 sent for settle speed (2.3 s for 12 presses on dev) and no-op undo steps; review running
Task 3 review of 293e047: CHANGES_REQUESTED. Important: slow settle (in fix); undo of setScore/setChooser drops the winner until a load. Minors sent with them: onSaved throwing, listGames host check, no-op undo steps
Task 3: Ruling: seat cap can be passed by simultaneous joins — 12 guests, cap 30, a lock isn't worth it — cost: a few extra seats
Task 3: Ruling: joinedAt/testedAt stay on the app clock — only break score ties and show yes/no — cost: two near-simultaneous joiners may swap order
Task 3: fix round 1/5 done by implementer (293e047..4e4a4cd, 1055 passed); scoped re-review running. Task 4 started from BASE 4e4a4cd
PAUSE (user, 2026-12-24): finish Task 4 with its review, and the Task 3 re-review; do NOT start Task 5 until the user says to continue. Friction map (content/friction-map.html in the brainstorm folder) awaits the user's clicks; no idea from it is approved
Task 3: fix round 1/5 (5 addressed, 0 open; commits 293e047..4e4a4cd)
Task 3: complete (commits 2ccb8a8..4e4a4cd, review clean; reviewer re-ran 1055 passed, 1 skipped, plus 800 random scenarios with the right winner)
Task 3: minor (deferred): undo rejects if the settle after it fails although the undo was saved -> catch it in the service at the start of Task 5
Task 3: minor (deferred): a settle query that never returns hangs presses that joined it in that process; load still names the winner
Task 3: minor (deferred): undoing a score change can re-pick a press that was saved over 50 ms late (not seen, not a regression)
Carry to T7: DATABASE_POOL_MAX in production probably needs a decision before the 12-phone script (946 ms with 2, 648 ms with 24, on dev, before broadcast)
Task 4: built (4e4a4cd..b8b96e0, 1135 passed, 1 skipped); review running
Task 4: complete (commits 4e4a4cd..b8b96e0, review clean; reviewer re-ran 1135 passed, 1 skipped; 10 of 11 planted leaks caught)
Task 4: minor (deferred): leak test can miss an optional pack field added later -> type the marked cell and supergame theme as Required<...>; do it with the Task 5 start
Task 4: minor (deferred): each broadcast leaves one small "leave" message in the shared realtime client's send buffer; accepted for the party
Carry to T5: toRemoteView takes (game, seats, presses). Carry to T6: clients ignore a view with a lower version
PAUSED here (user's request). Next: Task 5 (routes), only after the user says to continue
Working mode (user, 2026-12-24): never run into auto-compaction. Pause at a clean point from ~180k context tokens; the user presses "handoff & clear"
User (2026-12-24): the configurator takes as many rounds as wanted plus an OPTIONAL supergame, to fit the time. Code today: MAX_ROUNDS 5 in pack.ts, supergame already optional -> raise the round limit (needs spec line 89 changed)
User's friction picks (state/friction-picks.jsonl): cells, trim, facts, signin, door, rules, taps, fast, sleep, argue. Not picked: long (rounds solve it), net (clicked twice = off). My proposed fixes are not yet in spec or plan
Open: modifier types. Page content/modifiers.html shows 4 planned + new cells, round rules, player cards, and 6 more friction points; waiting for the user's clicks (state/events)
User's modifier picks (state/modifier-picks.jsonl, 2026-12-24): cat, bonus, double, thief, all (everyone writes), melt, nominus, surprise, shield, allin; friction: slow, deadphone, small, late. NOT picked: auction, safe (both planned, he earlier said "all special cells" -> asked him to confirm dropping them), duel, ally, hostplay, call
Name (user): "Кот в мешке" is shown as "Бобр в мешке" (display text only; the code value stays `cat`)
Names I suggested, waiting for his OK: thief "Бобр-воришка", melt "Плотина течёт", shield "Хатка", bonus "Подарок от бобра"; the rest stay plain
Order I proposed, waiting for his OK: before the party cat, bonus, double, thief, nominus, random-cell button, late start at lowest score, long-question warning; if time allows everyone writes (shares typing with the supergame); January melt, surprise, shield, allin
Next session: get those answers, update spec + plan (also raise MAX_ROUNDS), show it visually, then Task 5
DECIDED by the user (2026-12-24, overrides the split and order proposed above):
- Build ALL his picks before the party, no January split: cat, bonus, double, thief, all, melt, nominus, surprise, shield, allin; friction picks slow, deadphone, small, late; plus the first map's 10 picks (friction-picks.jsonl)
- Аукцион and Без риска are DROPPED, not postponed: remove `auction` and `safe` from CellType (pack.ts), spec, plan and any DTO
- English AND Russian must be supported; every cell type's name and rule is translatable. This overrides "all screens in English". Assumption to show him in the updated plan: every svoyak screen text comes from one EN/RU dictionary, language chosen per game
- PAUSE before implementation starts, and after every task: report, then wait for his go-ahead (overrides the skill's continuous execution)
- Pace: ship mode, as fast as is safe
Names EN / RU (theme names suggested by me, he did not object; confirm in the updated plan): cat Beaver in a Bag / Бобр в мешке (RU is his); bonus Beaver's Gift / Подарок от бобра; double Double / Двойная цена; thief Beaver Thief / Бобр-воришка; all Everyone Writes / Пишут все; melt Leaky Dam / Плотина течёт; nominus No Minus / Без минуса; surprise Random Surprises / Случайные сюрпризы; shield Lodge / Хатка; allin Double Me / Удвой меня
Next session: update spec + plan with all of this (also raise MAX_ROUNDS, optional supergame), show it visually, PAUSE for approval, then Task 5
LATER (user, 2026-12-24): we might need to generate pictures for different places in the game, probably close to the end of this mode. Put it in the updated plan as an optional late step, after the look is chosen (design pass, Dec 27) and before the rehearsal (Dec 30), so pictures match the final style
- Candidate places (my list, not confirmed): full-screen surprise for each modifier (Beaver in a Bag, Gift, Thief, Leaky Dam, Everyone Writes, Double), the two player cards, TV lobby, between rounds, supergame, winner screen, phone waiting screen
- Rules (my proposal): no text inside pictures (screens are EN and RU); every screen must work without its picture; keep files small for phones. How to generate them is not decided
Session 2 (2026-12-24 evening): spec and plan updated with all picks (uncommitted); Task 5 now starts with 5a (types, codes, migration), Task 10 is new (warm-up, one door, slower last winner). plan-checker running, then visual page content/updated-plan.html, then PAUSE for approval
User (2026-12-24): after he answers the page (state/events in .superpowers/brainstorm/110668-1798145379), write a handover; he starts a new session. No Task 5 in this session
APPROVED by the user (2026-12-24, "it seems ok", no clicks on the page): the updated plan with every default: one language per game; both cards per player, once each; the 0.2 s delay for the last winner off by default; the EN/RU names as listed; the rules marked "proposed" in the spec
Remaining before the handover: plan-checker's findings into the plan, commit spec + plan, write .superpowers/handover-svoyak-routes.md
plan-checker (2026-12-24): 13 defects in Tasks 5-10, all fixed in the plan; no design change. Tamper check clean
Ruling: spec gaps the checker found, settled by me: thief with no other player: nobody pays; Leaky Dam prices rounded, last-winner delay counts; Random Surprises for all rounds are drawn at the game's Start; in a No Minus round Lodge stays and Double Me is spent — cost: one line each in the special cells' or cards' plan
Briefs for Tasks 5-7 regenerated from the new plan. Next: Task 5 in a new session (.superpowers/handover-svoyak-routes.md)
CORRECTION (user's clicks on the plan page, read 2026-12-24; overrides "with every default" above): each phone chooses its own language, the TV has one language of its own (state.tvLanguage); ONE card per player, playing one gives up the other (svoyak_cards unique on seatId). Unchanged: 0.2 s delay off by default, names fine, start building. Spec, plan, briefs 5-7 and the handover updated
Ruling: phones and the remote start in the browser's language and remember a switch; the TV's language is asked at creation and changed from the remote; lost: nothing in the data, cheap to change
