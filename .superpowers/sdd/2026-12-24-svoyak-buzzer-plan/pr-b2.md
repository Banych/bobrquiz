feat(svoyak): add the warm-up, party codes on /join, a slower last winner

The last part of step 2 of the «Своя игра» mode. Follows #188.

**Warm-up**
- From the lobby the host opens one built-in question with the real buzzer, in English or Russian.
- It gives no points and shows nothing of round 1. Afterwards the game returns to the lobby.
- Players can still be renamed, removed or moved to another phone during it.

**Party codes on `/join`**
- A four-character code typed on the quiz's join page opens this mode's join page, with the code and the name filled in.
- Quiz codes (`JOIN-…`) and the demo code work as before.
- An unknown code says how quiz codes start and links back to the quiz's join page.

**A slower last winner**
- A switch on the remote, off by default, adds 0.2 s to the reaction of whoever gave the last right answer. Their phone says so.

**Good to know**
- No migration and no new settings. Games already saved in production keep working, with the switch off.
- Turning the switch while the buzzer is open affects only presses that arrive after it.
- ADR-030 records why the mode has its own tables.

**Checks**
- Unit 1700 passed / 1 skipped, lint 0 errors, build passes.
- The join and signed-out e2e specs: 9 of 9. The rest of the e2e suite was not run.
- Browser round on a production build with the dev database: 9 of 9 steps, no console errors.
- A security review found nothing. A whole-branch review found four minor points: two are fixed (not reviewed again), two are written down.
- Not tested yet: real phones, and a two-round game from a pasted pack on production.
