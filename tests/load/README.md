# Load Testing with k6

This directory contains k6 load tests for validating quiz game performance under concurrent load.

## Prerequisites

1. **Install k6:**
   ```bash
   # Windows (via Chocolatey)
   choco install k6

   # macOS (via Homebrew)
   brew install k6

   # Or download from https://k6.io/docs/getting-started/installation/
   ```

2. **Start dev server:**
   ```bash
   yarn dev
   ```

3. **Update quiz ID in config.js:**
   ```javascript
   quizId: 'your-quiz-id-here'
   ```

## Test Scenarios

### 1. Concurrent Player Joins (`concurrent-players.js`)
Tests system handling of 10→25→50 concurrent player joins over 2 minutes.

**Run:**
```bash
k6 run tests/load/concurrent-players.js
```

**Metrics:**
- Player join latency (target: <500ms P95)
- Session creation success rate
- Database connection pool usage

### 2. Answer Submission Storm (`answer-submission-storm.js`)
Tests 25 players submitting answers rapidly (simulates quiz round).

**Run:**
```bash
k6 run tests/load/answer-submission-storm.js
```

**Metrics:**
- Answer submission latency (target: <300ms P95)
- Realtime broadcast delay
- Leaderboard calculation time

### 3. Presence Heartbeat Load (`presence-heartbeat-load.js`)
Tests sustained heartbeat traffic (25 players, 30s intervals, 5 minutes).

**Run:**
```bash
k6 run tests/load/presence-heartbeat-load.js
```

**Metrics:**
- Heartbeat processing time (target: <100ms P95)
- Connection status accuracy
- No false disconnections

### 4. Svoyak buzzer (`svoyak-buzz.ts`)
Twelve phones on one svoyak game. Runs with Node, not k6: `yarn svoyak:buzz-test`, which loads
`.env.local`; a variable set in the shell wins over the file. Each phone has its own Realtime
connection, polls like the real one, and presses 200–700 ms after it saw the buzzer open.

**Local**, against `yarn build && yarn start`: makes test games, plays 30 openings and finishes
the games. Takes about 2 minutes. `HOST_COOKIE` as in "Host session" below, from an account in
`SVOYAK_HOST_IDS`; the script refuses it for any `BASE_URL` that is not on this network.

```bash
read -rs HOST_COOKIE && export HOST_COOKIE && yarn svoyak:buzz-test
```

**Production**, where the host's session stays in the host's browser: make a game, then give the
script its code and the public Supabase URL and anon key of the production project. It joins 12
seats and presses; you open the buzzer 20 times from the remote. Ctrl+C ends it early with a
report. Use a game made for this, because the seats stay in it.

```bash
BASE_URL=https://bobrquiz.com JOIN_CODE=ABCD NEXT_PUBLIC_SUPABASE_URL=… \
  NEXT_PUBLIC_SUPABASE_ANON_KEY=… yarn svoyak:buzz-test
```

**Result:** exit 1 when a press got no answer, a winner is wrong or a phone never saw the buzzer
open, 2 when it could not run; time alone never fails it. A press "sent in time, faster than the
winner, but answered late" also fails it: either the server chose wrongly, or that press was slow on
its way. The target is a P95 of 1 s from the first press to the winner. Presses are
spread over 500 ms and compete for 400 ms, so about 1 in 8 is late by design: judge delivery by the
late presses "sent within 400 ms of the first".

## Configuration

All k6 tests share configuration from `config.js`:
- `baseUrl` - API base URL (default: http://localhost:3000)
- `quizId` - Quiz to test against (must exist in database)
- `thresholds` - Performance targets for each operation
- `stages` - Load ramp-up/down patterns

### Host session

Starting and advancing a quiz are host routes: they answer 401 without a session and 404
when the signed-in account doesn't own the quiz. `answer-submission-storm.js` and
`presence-heartbeat-load.js` call them when the quiz isn't already Active, so they need the
owner's session in `HOST_COOKIE`:

1. Sign in at `/login` as the account that owns `quizId`.
2. In DevTools → Network, open any request to the app and copy the whole `Cookie` request
   header (the Supabase session cookie may be split into `.0` and `.1` parts).
3. Paste it at a hidden prompt, so it stays out of shell history and the process list (k6
   reads exported variables into `__ENV`; don't pass it with `-e`):

```bash
read -rs HOST_COOKIE && export HOST_COOKIE && k6 run tests/load/answer-submission-storm.js
```

4. Sign out afterwards: the cookie carries a long-lived refresh token, and signing out revokes
   it. Use a local or dev account, never a production session.

Player routes (join, answer, presence) stay anonymous and send no cookie.

## Performance Targets

| Operation     | Target P95 | Notes                                     |
| ------------- | ---------- | ----------------------------------------- |
| Player Join   | <500ms     | Includes DB insert + session creation     |
| Answer Submit | <300ms     | Includes validation + scoring + broadcast |
| Heartbeat     | <100ms     | Simple timestamp update                   |

**Note:** These targets are for production builds. Dev server (`yarn dev`) will be significantly slower due to hot-reload overhead.

## Interpreting Results

**Success Criteria:**
- ✅ 0% error rate (all requests return 2xx status)
- ✅ Latency within targets (P95 metrics)
- ✅ No false disconnections during heartbeat test

**Common Issues:**
- **High latency on dev server:** Expected - run tests against production build (`yarn build && yarn start`)
- **Setup timeout:** Reduce player count or increase `setupTimeout` in test options
- **404 errors:** Verify quiz ID exists and API routes are correct

## Test Output Example

```
✓ http_req_duration < 500ms
✓ http_req_failed < 1%

checks.........................: 100.00% ✓ 573 ✗ 0
http_req_duration..............: avg=189ms  p(95)=201ms
http_req_failed................: 0.00%   ✓ 0 ✗ 573
```

## Troubleshooting

**"Quiz not found" error:**
- Update `quizId` in `config.js` with valid ID from your database
- Run `yarn prisma:seed` to create demo quiz (set `SEED_QUIZ_OWNER_ID` to the owner's Supabase auth user id first, Authentication → Users; without it the seed exits before touching the database)

**Timeout during setup:**
- Reduce `totalPlayers` in test file
- Increase `setupTimeout` in test options
- Check dev server isn't overwhelmed

**Player name duplicates:**
- Uses timestamp + iteration number for uniqueness
- If still duplicated, check `generatePlayerName()` in config.js

## References

- [k6 Documentation](https://k6.io/docs/)
- [Load Testing Best Practices](https://k6.io/docs/test-types/load-testing/)
- [R5 Phase 5 Session Notes](../../docs/progress/sessions/2026-01-31-r5-phase5-load-testing.md)
