feat(svoyak): add a party game mode with a phone buzzer

Adds «Своя игра» as a mode of its own: a board on the TV, a buzzer on every guest's phone and a remote for the host. This first part plays one round on a built-in 3 × 3 test board. Pasting your own questions, fixing scores and special cells follow in later PRs.

**What it does**
- Guests scan a QR code, type a name and get a button; no account needed. Scanning again gives them their seat back.
- The best reaction among the presses within 0.4 s of the first one wins. Each phone measures its own reaction, so slow Wi-Fi delays a press but does not lose it.
- The host opens cells, opens the buzzer, judges and undoes from the remote. English and Russian, chosen per screen.
- Only accounts listed in `SVOYAK_HOST_IDS` can host. Nothing in the menus links to the mode yet.
- The existing quiz's behaviour does not change. The mode has its own tables, routes and pages.

**Affects the whole site**
- `vercel.json` moves all server functions from Washington to Dublin, next to the database. Every page and route moves with this merge.

**Before the merge, in this order**
1. Apply the two migrations to production (`svoyak_*` tables only).
2. Set `SVOYAK_HOST_IDS` in Vercel Production. Without it nobody can host the mode.

**After the merge**
- Check that `x-vercel-id` on bobrquiz.com shows `dub1`.
- Run `yarn svoyak:buzz-test` against production, then the test with real phones.

**Checks**
- Unit 1479 passed / 1 skipped, lint 0 errors, build passes.
- Browser round on a production build: 29 of 29 scenarios. The quiz's own e2e suite was not run.
- 12 scripted phones, 30 openings, run locally: the winner is on the TV 806 ms after the first press (median), P95 828 ms; 0 of 345 presses lost, 0 wrong winners.
- A whole-branch review and a security review; what they found is fixed, except one party-only limit that is written down.
- Not tested yet: iPhone Safari, keeping the screen awake (needs https), and timing on production.
