# Task 5 report (implementer's, condensed by the controller)

Status: DONE_WITH_CONCERNS. Commits 8f58955 (5a), f887060 (5b) on base e855b72.

- Migration 20261224210000_add_svoyak_cards_and_asks: SQL from Prisma's offline diff plus the RLS line (--create-only refuses without a terminal), applied on dev with yarn prisma:migrate; live database vs schema: no difference.
- setTvLanguage leaves an undo step. Removed seats count as notFound.
- POST games has no game to check an owner on: the may-host check runs in createTestGame, after the body check (400 for a bad body, 404 for a non-host with a good one).
- Ids in bodies capped at 64 characters, join codes at 20.
- Routes import the view mappers from @application/mappers.
- A view read or broadcast that fails after a saved action or undo is logged; the answer stays { ok: true }.
- RED: 5a 6 failed then 56 failed; 5b 58 failed of 61 against 501 stubs. GREEN: full run 1268 passed, 1 skipped, exit 0; lint 0 errors; tsc clean.
- Concerns: limits count per server instance; GET game and GET seat have no limit; routes ran only against a mocked service, never the dev database or real Realtime.
