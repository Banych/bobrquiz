feat(svoyak): play your own questions and fix seats mid-game

Adds the two things a real «Своя игра» evening still needed: your own questions, and a way to repair mistakes during a game. Follows #187. Warm-up, a slower last winner and party codes on `/join` come in the next PR.

**Your own questions**
- The host copies a ready prompt for any AI chat, pastes the answer and sees the board at once. Every mistake is named by its place, a typo by its line.
- A pack with mistakes can be saved, but a game starts only when there are none.
- A game copies its pack at the start, so later edits or deleting the pack don't touch it.
- Only normal cells can be played for now. Special cells and the supergame come later, and the preview says so.

**Fixing things from the remote**
- Set a score (below 0 too), rename a player, or remove one and undo it.
- Move a seat to another phone: the guest joins there with the same name and keeps the score; the old phone stops working.
- A late guest starts with the lowest score.
- End a round early, go to the next round, finish the game.

**Good to know**
- No migration and no new settings: the tables are already in production.
- While a move is open, anyone who joins with that name gets the seat. That is fine for a private party; it needs a one-time code before the mode opens to strangers.
- The existing quiz does not change.

**After the merge**
- End the two test games in production (`EJER`, `FQ6X`) with the new Finish button.

**Checks**
- Unit 1640 passed / 1 skipped, lint 0 errors, build passes.
- Browser round on a production build with the dev database: 16 of 16 steps, no console errors, from pasting a two-round pack to the final table. The quiz's own e2e suite was not run.
- A whole-branch review and a security review found nothing critical or important. Five of the small findings are fixed; the rest are written down.
- Not tested yet: a game on real phones, and a pasted pack on production.
