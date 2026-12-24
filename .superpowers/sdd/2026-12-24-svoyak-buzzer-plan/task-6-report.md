# Task 6 report (implementer's, condensed by the manager)

Status: DONE_WITH_CONCERNS. Commit 11bc2b1 on base 14df6c3: 41 files, 3994 insertions. NOT yet reviewed.

- Screens: games list /host/svoyak, join /svoyak?code=, phone /svoyak/<gameId>, TV and remote under /host/svoyak/<gameId>/.
- Implementer's runs: 1441 passed, 1 skipped, exit 0; lint 0 errors; tsc clean; build exit 0. One earlier full run failed on an old test that fails by chance 1 time in 24 (question.test.ts, "should randomize options"); not touched.
- Browser check: 29 of 29, no console errors, test games deleted. Re-run against a dev server on port 3000:
  cd /home/banykinv/Documents/repos/bobrquiz && node --env-file=.env.local node_modules/.bin/tsx /tmp/claude-1000/s/651611966372/scratchpad/svoyak-check.mts
  Screenshots: /tmp/claude-1000/s/651611966372/scratchpad/svoyak-shots/
- Timing on dev, 3 phones, 27 openings a run, first press leaving a phone to the winner's name on the TV: median 824-830 ms, 95th percentile 839-893 ms, max 962 ms; target met. Late presses 0, 3 and 0 of 54.

## Decisions
mayHost(userId) added to the service, so a non-host gets not found on the games list. Requests time out after 8 s, a press after 5 s. Broadcasts get a plain shape check. A touch from before "Press" was on the screen counts as early. SVOYAK_HOST_IDS set in .env.local.

## Concerns
1. Real phones against a dev server: the QR uses the address the TV page was opened with, so localhost fails; Next's dev server may block other origins; wake lock needs https. A preview deploy avoids these but needs SVOYAK_HOST_IDS and a database with the svoyak tables.
2. The remote has no End round, Next round or Finish (Task 9): after all cells only Undo remains.
3. Scanning the QR again shows the join form and the old name is taken. Likely at a party: small fix.
4. A steady flood of forged broadcasts with rising versions could keep cancelling polls; a single one heals.
5. The last 80 or so characters of VERCEL_OIDC_TOKEN (part of its signature, not usable alone) reached the agent's output.

## Unverified
Real phones, iOS Safari, wake lock, audible test sound, timing with 12 phones or on production. Hooks have no unit tests of their own (no DOM setup).
