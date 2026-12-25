# Svoyak clips, first half: upload, trim and preview in the editor

Status: ✅ Complete — PR #197, PR #198

This is step C2 of `2026-12-24-svoyak-buzzer-plan.md`. The rules come from "Clips on the question" in
`2026-12-24-svoyak-mode-design.md`, approved on 2026-12-24. "Decided" marks what stands there or on the
approved page (`assets/2026-12-25-svoyak-pine.html`); "My call" marks what this spec adds.

## Why

The party is about questions with sound and video. Vlad needs the editor to attach them before the
real pack can be finished. Playing them in a game is the next step (C3).

## Goals

- A sound, a video or a picture can be added to a question and to an answer, and is still there after
  "Save" and a reload.
- Start and end are set in the editor, and the preview plays exactly that part, as the TV will.
- Only the pack's owner can upload or delete. The server trusts nothing the browser says about a file.
- Nothing a host does in the editor loses an uploaded file without a confirmation.

## Non-goals

- Clips during a game: the TV, the remote's Play and Pause, the buzzer that opens with the clip (C3).
- Links on the right answer (C3). The import format already accepts them; the editor does not show them.
- Clips in the supergame (step E). The editor does not edit a supergame yet.
- Converting or compressing files, a real waveform, YouTube as a question clip.

## Anti-goals

- A file that is not what it claims to be stays on the storage domain.
- Someone without the link can list the file names, or find out that a pack exists.
- A pack looks ready to play, and its sound question is silent in the game.
- An upload stopped halfway takes up the host's space for good.

## Approaches

| | A. Browser to storage, with a one-time address | B. Through our server, like quiz images | C. Links to files hosted elsewhere |
|---|---|---|---|
| Largest file | 25 MB (our limit) | About 4 MB: Vercel refuses larger bodies | No limit |
| Type and size | Checked after the upload; a bad file is deleted | Checked before it is stored | Never checked |
| At the party | Our storage | Our storage | Depends on other sites |

**A (decided).** B cannot carry a video. C can break in the middle of the party.

## How an upload works

1. The browser reads the first bytes of the chosen file, finds its type with the same rule as the server,
   and refuses a wrong type or more than 25 MB at once.
2. It asks the server for a place: name, size, type. The server checks the owner and the space left,
   stores a `SvoyakClip` row with `ready: false`, and answers with an address for one file.
3. The browser sends the file to that address and shows the percentage. "Cancel" stops it.
4. The browser reports the end. The server asks storage for the size and content type, reads the first
   4 KB, and compares. All good: the row gets the real size and `ready: true`. Otherwise the file and
   the row are deleted, and the editor says why.

The table `svoyak_clips` exists since 2026-12-24 with every column this needs. **No migration.**

## Files and limits

| Kind | Types | Recognised by |
|---|---|---|
| Picture | JPEG, PNG, GIF, WebP | `detectImageType` in `media-file.ts`, reused |
| Video | MP4, WebM | `ftyp` box; EBML header with the WebM doctype |
| Sound | MP3, M4A | ID3 tag or an MPEG layer III frame; `ftyp` with an M4A brand |

- 25 MB a file and 400 MB a host, across all packs (decided). At most 200 files a host (my call).
- Not accepted: iPhone MOV files (`ftyp` with the `qt` brand). The message says to convert to MP4 (my call).
- A valid MP4 can still hold a codec the TV's browser cannot play. The editor then shows "This browser
  cannot play the file" and keeps it. The preview should be tried on the laptop used at the party.
- The space is reserved at step 2 from the announced size, under a database lock per host as in
  `createPack`, so parallel uploads cannot pass the limit. A file larger than announced is refused.
- Upload addresses are valid for 2 hours (Supabase) and cannot overwrite a file. Rows still not ready
  after 3 hours are removed with their files at the host's next upload (my call).
- Left open: a host who deletes a clip within those 2 hours can send a file to the old address again, and
  it would not be counted. The reviews of PR 1 found the same after a refused upload or a deleted pack, and
  that a file can be larger than announced until `ready` is called (ADR-031). Only accounts in
  `SVOYAK_HOST_IDS` can do it. Close it before the mode opens to everybody.

## Storage

- A new public bucket `svoyak-clips`, limited to 25 MB and to the types above. Path:
  `<packId>/<random>.<ext>`. The original name is kept only in the database.
- **No storage policies at all (my call).** `quiz-media` has a public read policy, which also lets anybody
  list its files. A public bucket serves files by address without one, so here nobody can list them.
- Anyone who has a file's address can open it. That is why C3 must give an address to the TV only when
  its cell may be known. Loading a round's clips ahead on the TV is the one planned exception.
- Files are cached for a year, because a path never gets a second file (my call). This also saves the Free
  plan's monthly traffic.
- A new decision record (ADR-031) extends ADR-028: the browser may send bytes to storage, but only to an
  address that the server gave out after the owner check.

## Routes

All under `/api/svoyak/packs/[packId]`, with `requireHost`, `requireIds` and the owner check before the body is
read. Someone else's pack or clip is the same 404 as a missing one.

| Route | Body → answer | Refusals |
|---|---|---|
| `POST clips` | `{ name, bytes, contentType }` → `{ clipId, uploadUrl }` | `clipType`, `clipTooBig`, `clipsFull`, 30 a minute |
| `POST clips/[clipId]/ready` | → `{ id, name, kind, bytes, url }` | `clipType`, `clipTooBig`, `clipMissing` (nothing arrived) |
| `DELETE clips/[clipId]` | → `{ ok }`; also cancels an upload | `clipInUse` when the saved pack uses it |

- The editor page passes the pack's ready clips to the editor, so there is no list route.
- `ready` may be sent again and gives the same answer.
- `PUT` of a pack refuses (`clipMissing`) a clip that is not a ready clip of this pack. `POST` of a new pack
  refuses any clip.
- A delete removes the file first and the row second, so a failure can be repeated.
- Deleting a pack deletes its files first, then the pack (decided). Its confirmation says that games already
  made from it lose their clips too.
- A missing service-role key is a loud 500, as with quiz images.

## In the pack

- A cell gets `clip` and `answerClip`: `{ id, from?, to? }`, the type that `domain/svoyak/pack.ts` already has.
  `from` and `to` are seconds with one decimal, and `to` is later than `from` (my call: a whole second is too
  coarse for a melody). A picture has neither.
- **A cell with a clip counted as "Cannot be played yet" until C3 (my call; C3's screens lifted it on 2026-12-25),** the rule for everything that is
  not built. A pack with clips could be saved and previewed, but no game could start from it. Without
  this, its sound questions would have been silent.
- "Show the pack as text" leaves clips out, like the ticks. A pasted pack keeps a clip where question and
  answer are the same as before; all other files stay in the list below (decided).
- The prompt for Claude does not mention clips.

## In the editor

As drawn on the approved page:

```
 Question  [ What film is this melody from? ]
 ┌ Sound for the question ─────────────────┐
 │ melody.mp3 · 3.1 MB                     │
 │ ▶  ──●━━━━━━━━━━━●────────   0:12–0:38  │
 │ Start [ 12.0 ]     End [ 38.0 ]         │
 │ [Set start here] [Set end here]         │
 │ [Replace]  [Take off]                   │
 └─────────────────────────────────────────┘
 [Show as on the TV]
 Answer    [ The Irony of Fate ]
 [Add a clip to the answer]
```

- "Add a sound, video or picture" offers a new file or one already uploaded to this pack.
- "Set start here" and "Set end here" take the player's current position (my call; the page has only the
  two sliders). The page's drawn waveform becomes a plain line.
- "Take off" and "Replace" leave the old file in the list. Like every change, they count after "Save".
- **Clips of this pack:** a folded list with name, size, where each is used, and "Delete" for unused ones,
  after a confirmation. It shows how much of the 400 MB is taken.
- "Show as on the TV" shows the clip large with the text below and plays the chosen part, with Pause and
  From the start. The answer gets the same preview. C3 reuses the player on the TV.
- The grid marks cells that have a sound, a video or a picture.
- A pack that is not saved yet says "Save the pack first" instead of the button, because a file needs a pack.
- One upload at a time. The rest of the editor keeps working. If another cell is open when it ends, the file
  waits in the list. Closing the tab during an upload asks first (all my calls).
- An upload with no progress for 30 s stops with "The connection was lost. Try again" (my call).
- Every text is in `svoyak-text.ts`, in English and Russian.

## Two PRs

Together this is about 20 files, past the ship profile's 10, so it is split. Each part is safe to deploy
alone.

1. **Server:** clip rules, storage, service, routes, saving and deleting packs, ADR-031, the bucket's SQL in
   `docs/guides/MEDIA-UPLOADS.md`. Gets the security review. Nothing changes on screen.
2. **Editor:** upload, trimming, preview, the list of clips, texts.

## Checks

- Unit: every accepted type and near misses (MOV, SVG, HTML named .mp4, empty, cut short); the limits,
  including two reservations at once; wrong size or type after the upload; old unfinished rows; another
  host's pack and clip on each route; clips on save, paste, text and pack deletion; the trim rules.
- On dev, 2026-12-25, by hand: 18 reservations of 25 MB, 6 at once, next to a clip of 5 KB: 15 went through
  and 3 were refused.
- On dev, not mocked: a script like `media:check-non-owner` shows that a signed-in non-owner and a visitor
  cannot upload, overwrite, delete or list in the bucket, and that a used address cannot overwrite.
  Done 2026-12-25 with `yarn svoyak:check-clips`; the signed-in user was a host, the stricter case.
- On dev: a 25 MB file uploads in full. Supabase recommends resumable uploads above 6 MB; plain upload is
  my call for its simplicity. If it fails on home Wi-Fi, resumable upload is the fallback. Done 2026-12-25
  with the same script: 25 MB in 3.3 s from the development machine.
- Playwright: upload a short MP3, trim it, save, reload, preview, delete. Run locally; CI has no browser tests.
- `yarn lint`, `yarn test:run`, `yarn build`.

## Rollout

1. The bucket on dev, after Vlad's OK.
2. PR 1: reviews, Vlad's OK on its text.
3. The bucket on production, after a separate OK and **before** PR 1 is merged. Also check there that the
   project's own file limit is at least 25 MB.
4. Merge PR 1, then PR 2 the same way. Then one real upload on production. Done 2026-12-25: Vlad uploaded a
   23.5 MB file there and played it in the editor. The exact file limit of the project was not read.

Undoing it: revert the PRs, latest first (#200, #199, #198, #197), because games now play these clips. The
bucket and rows can stay.

## Left to the builder

File and component names, exact wording, how progress is measured, the look of the marks in the grid.
