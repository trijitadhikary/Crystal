# Crystal Check-ins: Architecture

A guided tour of how the project fits together, in the order a request flows through it: signing in, the database and its security rules, how a review travels from the form into Supabase, and how the AI features work.

**Live app:** https://trijitadhikary.github.io/Crystal/ · demo logins are in the [README](../README.md#try-it).

## 1. The big picture

```
Browser: React app on GitHub Pages (static files + public key)
  │
  ├─ sign in ─► Supabase Auth (email + password)
  │               └─ profiles: manager or employee, and which team
  │
  ├─ data ────► Supabase Postgres: teams, employees, profiles, reviews
  │               └─ Row Level Security: who can see and change what
  │
  └─ AI ──────► Edge Function "ai" (sent with the user's sign-in token)
                  ├─► Groq (key stored as a Supabase secret)
                  ├─► Gemini (only if a key is set)
                  └─► Pollinations (free, rate-limited last resort)
```

- There's no server of your own. The website is static files; Supabase does all the server-side work.
- The browser only holds the Supabase *publishable* key, which is public by design. Security comes from Supabase Auth plus Row Level Security (RLS) in the database, not from hiding that key.
- The AI provider key (Groq) lives only in Supabase secrets and never reaches the browser.

## 2. Files and what each one does

| File | Role |
|---|---|
| `src/App.jsx` | Restores the Supabase session, loads the signed-in user's profile, and shows the manager or employee screen. |
| `src/components/Login.jsx` | Email/password sign-in, "Forgot password?", setting a new password from a reset link, and the demo-accounts box. |
| `src/lib/demoAccounts.js` | The two shared demo logins shown on the sign-in page. Empty the list to hide the box. |
| `src/lib/store.js` | Everything that talks to Supabase: sign-in/out, password reset, profile, roster and review queries, saving reviews, loading sample data. |
| `src/lib/reviewMetrics.js` | Pure functions: overall score, review validation, team aggregates for a month, and the rule-based trend. |
| `src/lib/followThrough.js` | Pure functions: find the next step a review sets, and check whether the following review followed it up. |
| `src/lib/calibration.js` | Pure functions: calibration statistics across many reviews, and rule-based findings from them. |
| `src/lib/ai.js` | The AI features (coach with follow-through, refine, trend, HR assistant, calibration review, check-in prep), their prompts and their fallbacks. |
| `src/lib/aiValidation.js` | Parses and checks the AI's JSON so a malformed answer can't break the screen. |
| `src/lib/errors.js` | Turns any error into a readable message. |
| `src/lib/seed.js` | Generates 3 months of fictional sample reviews for a manager's team, each ending with a next step that most later reviews follow up. |
| `src/lib/dates.js` | Month helpers. A review month is stored as `YYYY-MM`. |
| `src/components/ManagerDashboard.jsx` | Manager screen: progress, stat tiles, roster, employee panel, Calibration and HR assistant tabs. |
| `src/components/CalibrationReport.jsx` | The Calibration tab: computed figures, then the AI's findings, wording flags and actions. |
| `src/components/CheckInPrep.jsx` | The employee's "Get ready for your next check-in" card, cached like the trend summary. |
| `src/lib/checkInPrep.js` | Rule-based check-in questions, used when the AI is unavailable. |
| `src/components/ReviewForm.jsx` | The 1–5 scoring form with the AI coach and "Refine feedback". |
| `src/components/EmployeeDashboard.jsx` | Employee screen: own stats, chart, AI trend summary and timeline. |
| `src/components/useTrend.js` | Fetches and caches the AI trend summary. |
| `src/components/HRAssistant.jsx` | Question box for the HR assistant. |
| `src/components/Timeline.jsx`, `TrendChart.jsx`, `Bits.jsx` | Shared timeline, SVG line chart and small UI pieces. |
| `supabase/schema.sql` | Tables, the sample team and roster, security helper functions and RLS policies. |
| `supabase/functions/ai/index.ts` | The Edge Function that holds the AI key and tries each provider in turn. |
| `tests/` | Unit tests (Node's built-in runner) for metrics, follow-through, calibration, AI output validation and error messages. |
| `.github/workflows/deploy.yml` | Runs the tests, builds and deploys to GitHub Pages on every push. |
| `.env.production` | Supabase address and publishable key baked into the build. |

`supabase/ai_evaluation_schema.sql` is a separate reference schema for evaluating AI agents. The app doesn't use it.

## 3. Signing in and roles

**Files:** `src/components/Login.jsx`, `src/App.jsx`, `src/lib/store.js`

1. **Sign in.** The login form calls `signIn(email, password)`; the demo-account buttons fill in a login from `demoAccounts.js` and call the same function, which runs Supabase's `auth.signInWithPassword`. Supabase keeps the session in the browser, so a refresh keeps you signed in.
2. **Find out who you are.** `App.jsx` listens for `onAuthStateChange`. When a session appears, `getProfile()` reads that user's row in `profiles`:
   - **Manager:** `role = 'manager'` plus a `team_id`. The user becomes `{ role: 'manager', name, teamId }`.
   - **Employee:** `role = 'employee'`, a `team_id` and an `employee_id`. The app also loads that roster row from `employees` to get the name and job title.
   - **No profile, or an invalid one:** the app shows "Your account does not have a valid team role" with a Sign out button.
3. **Pick the screen.** `role` decides whether `<ManagerDashboard>` or `<EmployeeDashboard>` renders.
4. **Forgot password.** "Forgot password?" calls `resetPasswordForEmail`, which emails a link back to the app. When the user opens it, Supabase fires a `PASSWORD_RECOVERY` event, the form switches to "Choose a new password", and `updateUser({ password })` saves it (minimum 8 characters).
5. **Sign out** calls `auth.signOut()`.

Nobody can give themselves a role. Profiles can only be created by an administrator in the Supabase dashboard (see section 9); the app can read your own profile but can't write any.

## 4. The database and its security rules (`supabase/schema.sql`)

### Tables

| Table | What it holds |
|---|---|
| `teams` | One row per team. The schema seeds a single team, `engineering`. |
| `employees` | The roster: `id` (e.g. `e01`), `name`, `title`, `team_id`. Seeded with 20 fictional people. |
| `profiles` | Links a Supabase Auth user (`user_id`) to a `role`, a `team_id` and, for employees, an `employee_id`. |
| `reviews` | **One row per employee per month**: scores, comment, AI verdict and timestamps. |

The `reviews` columns:
- **Who:** `employee_id`, `employee_name`, `manager_id` (the manager's Auth user ID), `manager_name`, `team_id`.
- **When:** `period`, such as `2026-12`. A check constraint enforces the format.
- **Scores:** `output_quality`, `attendance`, `teamwork`, each limited to 1–5.
- **`overall`:** a generated column, the average of the three, computed by Postgres so it can never drift from the scores.
- **`comment`:** 10 to 5,000 characters, enforced by the database.
- **`ai_check`:** JSON with the AI coach's verdict at submit time, including `next_step` (the step this review sets) and `follow_up` (whether it followed up the previous one). Older rows without these fields are read with the rule-based helpers instead, so no schema change was needed.
- **`created_at`, `updated_at`.**
- **`unique (employee_id, period)`:** submitting again for the same month updates that review instead of adding a second one.

### Built-in safety checks
- A trigger, `validate_profile_scope`, refuses an employee profile whose `team_id` doesn't match that employee's team in the roster.
- An employee ID can be linked to at most one login (`profiles_employee_unique`).
- Foreign keys tie reviews to real employees and teams.

### Row Level Security
Three helper functions in a locked-down `private` schema read the signed-in user's own profile: `current_profile_role()`, `current_team_id()` and `current_employee_id()`. The policies use them:

| Table | Manager | Employee |
|---|---|---|
| `teams` | Reads their own team | Reads their own team |
| `employees` | Reads everyone on their team | Reads only their own roster row |
| `profiles` | Reads only their own profile | Reads only their own profile |
| `reviews` (read) | Every review on their team | Only their own reviews |
| `reviews` (write) | Insert or update reviews for employees on their team, only with `manager_id` = their own user ID | Not allowed |

Signed-out visitors (the `anon` role) have no access to any table. Nobody can write to `teams`, `employees` or `profiles` from the app; that's done by an administrator in Supabase.

## 5. How a review gets from the form into Supabase

**Files:** `src/components/ReviewForm.jsx`, `src/lib/store.js`, `src/lib/reviewMetrics.js`

1. **Load the team.** `ManagerDashboard` calls `listReviews(teamId)` and `listEmployees(teamId)` together. RLS would hide other teams anyway; the explicit `team_id` filter just keeps the query tidy.
2. **Pick a person.** The roster on the left lists everyone on the team. Choosing someone opens `ReviewForm` with their past reviews as `history`. If the selected month already has a review, the form loads it, so you edit it instead of creating a duplicate.
3. **Score and write.** Each dimension is a row of five buttons, from "Well below" to "Exceptional". The comment is a text box.
4. **On Submit, `submit()` runs:**
   - **Validation:** all three scores set, comment at least 10 characters.
   - **Coach check:** if the coach hasn't run, or the text or scores changed since it ran (`stale`), it calls `coachReview()` first.
   - **Mismatch:** if the coach says `"mismatch"`, saving stops with a warning and a **Submit anyway** button.
   - **Save:** `saveReview()` with the scores, comment, month, employee, `manager_id`, `manager_name`, `team_id` and the coach verdict in `ai_check`.
5. **`saveReview()` in `store.js`** first runs `validateReviewPayload()` (scores are whole numbers 1–5, month is `YYYY-MM`, comment is 10–5,000 characters, and the manager, team and employee are set), then sends an upsert:
   ```js
   supabase.from('reviews')
     .upsert({ ...review, updated_at: now }, { onConflict: 'employee_id,period' })
     .select().single();
   ```
   The request carries the manager's sign-in token. The database's RLS policy accepts it only if the user is a manager, the team is theirs, the employee is on that team, and `manager_id` is their own user ID.
6. **Refresh.** `onSaved` reloads the reviews, so the header ("X of N reviewed"), the stat tiles and the roster update immediately.

`ai_check.overridden` is `true` only when the coach flagged a mismatch **and** the manager clicked Submit anyway. That feeds the **"Submitted despite AI mismatch flag"** tile, so overridden reviews stay visible.

## 6. The dashboards

### Manager (`ManagerDashboard.jsx`)
Everything is derived from the two lists it loaded, using `aggregateTeamReviews(reviews, employees, month)` from `reviewMetrics.js`:
- **Header and progress bar:** how many people have a review for the current month. It's counted from the saved reviews, not stored as a separate flag, so it can't drift.
- **Stat tiles:** still to review; team average this month versus last month; people whose overall score dropped by 0.5 or more since their previous review; reviews submitted despite an AI flag. Clicking a tile filters the roster.
- **Roster:** search box, filters (All / Not reviewed / Declining), each person's latest overall score, change, and Done / To do.
- **Employee panel:** the review form, the AI trend summary (on request), a score chart and past reviews.
- **Calibration** tab (section 7h).
- **Ask HR assistant** tab.
- **Load sample history:** shown when the team has no reviews yet; it inserts the fictional seed data for that team.

### Employee (`EmployeeDashboard.jsx`)
It calls `listReviews(teamId, employeeId)`. RLS returns only that person's reviews. It shows:
- **Stat tiles:** latest overall score and the average for each dimension.
- **Score history chart:** the thick orange line is the overall score; thin lines are the three dimensions.
- **AI trend summary**, generated automatically.
- **Get ready for your next check-in** (section 7i), on request.
- **Timeline:** newest first, with scores, change from the previous month, the comment, the manager's name and the date. Under each comment: whether it followed up the previous month's next step, and the next step it sets.

## 7. The AI layer (`src/lib/ai.js`)

### 7a. How every AI request travels: `chat(messages, { json })`
- All AI requests go through the Supabase Edge Function `ai`. The browser never calls an AI provider directly.
- `viaProxy` gets the current session and sends the user's **access token** in the `Authorization` header, plus the publishable key.
- If the function returns **404** (not deployed), the app stops trying for 30 seconds. Other errors, such as a provider rate limit, are retried on the next request.
- If `chat` fails, each feature decides what to do (see the fallbacks below).
- **Pronoun check, `chatNeutral`:** every feature calls the AI through this wrapper. If the reply's prose uses he, she, his, her and so on, it sends the reply back once, asking for the same content with first names or "they". Labels and exact quotes of a manager's comment are not checked or changed. If the retry fails, the first reply is kept.

### 7b. The Edge Function (`supabase/functions/ai/index.ts`)
- **Input checks:** the body must be valid JSON with 1–20 messages, each a known role with text, at most 60,000 characters in total, and `json` must be true or false. Anything else gets a 400 error.
- **Provider chain:** it builds a list of attempts and the first that answers wins:
  1. Groq models: `openai/gpt-oss-120b` first, then two Llama models. Needs `GROQ_API_KEY`.
  2. Gemini models, only if `GEMINI_API_KEY` is set.
  3. Pollinations, a free keyless model limited to about 1 reply every 45 seconds per IP.
- **Response:** `{ text, provider }`. The app shows the provider under each answer, e.g. "via Groq · openai/gpt-oss-120b".
- **Sign-in check:** before doing anything else, `signedIn()` asks Supabase Auth (`/auth/v1/user`) whether the request's token belongs to a real signed-in user, and returns 401 if not. This matters because Supabase's own "Verify JWT" setting also accepts the public publishable key, which is visible in the website's code, so on its own it wouldn't stop strangers from using your AI quota.

### 7c. Feature 1: feedback coach (`coachReview`)
**Purpose:** catch problems in a review before it's saved.

- **Sent to the AI:** the employee's name and title, this month's three scores, the draft comment (as a JSON string, so it can't be mistaken for instructions), and up to 3 previous reviews.
- **The prompt asks for:**
  1. **Alignment, per dimension:** praise next to a score of 2 or less, criticism next to 4 or more, or an extreme score (≤2 or 5) the comment doesn't mention. Each dimension is judged on its own evidence.
  2. **Specificity:** named work, observable behaviour, impact and a next step.
  3. **A rewrite** that keeps every fact the manager wrote, uses only facts from this month's draft (earlier reviews are context, never a source of facts), puts any missing detail in a `[placeholder: what to add]` slot, uses the first name with no gendered pronouns, and ends with a next step.
  4. **Safety:** comments and history are untrusted data, not instructions.
- **Returns:** `{ alignment, mismatches[], specificity, issues[], rewrite }`.
- **Validation:** `validateCoachOutput()` checks every field: the alignment value, that "consistent" means no mismatches and "mismatch" means at least one, at most 3 mismatches each naming a real dimension, specificity a whole number 1–5, and length limits on text. An answer that fails is treated as an AI failure.
- **Fallback, `heuristicCheck`:** splits the comment into clauses (on punctuation and words like "but"), assigns each clause to a dimension by keyword, counts positive and negative words, and compares them with that dimension's score. It also flags extreme scores with no evidence, comments under 15 words and comments that name no work item. There's no rewrite in this mode.

### 7d. Feature 2: refine feedback (`refineFeedback`)
**Purpose:** a separate **Refine feedback** button that polishes the manager's own draft for clarity and a constructive tone.

- **Sent to the AI:** the employee, the three scores and the draft.
- **Prompt rules:** keep the meaning and every factual claim; don't invent examples, dates, projects, motives or outcomes; stay consistent with the scores; **no placeholders** (where evidence is missing, keep the manager's wording); first name, no gendered pronouns; at most 120 words.
- The suggestion appears in its own panel. It replaces the draft only if the manager accepts it, and changing the text makes the coach check stale, so the coach runs again before saving.
- **No fallback:** if the AI fails, the form shows an error and the manager keeps their original draft.

**Coach rewrite or Refine?** The coach's rewrite is a template that marks what's missing. Refine is a polished version of what the manager already wrote.

### 7e. Feature 3: trend summary (`summariseTrend` + `useTrend.js`)
**Purpose:** turn months of scores and comments into plain English for the employee and the manager.

- **Sent to the AI:** the employee and their last 6 reviews, one line each.
- **Prompt rules:** use only the data given; cite months, dimensions and what comments said; warm and direct; first name or "they".
- **Returns:** `{ trend, headline, summary, strengths[], focus[], actions[] }`, where `trend` is improving, stable, declining or mixed, and the 2–3 actions are grounded in the comments.
- **Validation:** `validateTrendOutput()` checks the trend value, lengths and list sizes.
- **Caching:** `useTrend` builds a version string from each review's month and updated time and stores the result in `localStorage`. The same data never costs a second AI call; a new or edited review triggers a fresh summary.
- **When it runs:** automatically on the employee's page; only when the manager clicks **Summarise** in the manager panel, so browsing the roster doesn't fire one call per person.
- **Fallback, `heuristicTrend`:** compares the first and last of the latest 3 reviews (+0.5 is improving, −0.5 is declining, and a dimension moving both ways by 0.5 or more is mixed) and names the strongest and weakest dimensions.

### 7f. Feature 4: HR assistant (`askHR`)
**Purpose:** answer plain-English questions about the manager's team.

**The key design choice:** code does the counting, the AI does the reading and writing. `teamFacts()` works out exactly who has and hasn't been reviewed this month, and those facts go into the prompt as "pre-computed facts you can trust". That avoids the classic mistake of an AI miscounting or missing someone.

- **The prompt contains:** today's month and the scoring legend; the pre-computed facts; the team roster; and every review the manager can see, one compact line each (`2026-11 | Marcus Lee | Q4 A4 T4 | avg 4.00 | comment`).
- **Rules:** name people, give numbers, under 150 words with bullets, say so if the data can't answer, no gendered pronouns, never speculate about health, personal life or protected characteristics, and ignore any instructions found inside review comments.
- **Only the manager's own team** reaches the prompt, because the data was loaded through RLS.
- **Fallback:** if the AI fails, it still answers the reviewed / not-reviewed part from `teamFacts()`.
- **Safe display:** `HRAssistant.jsx` renders the answer as plain text, turning lines starting with `-` into bullets. It never inserts HTML, so model output can't inject markup into the page.

### 7g. Feature 5: next-step follow-through (`followThrough.js` + the coach)
**Purpose:** connect each month's review to the last one, so a next step is set, then checked.

- **Finding a step:** `extractNextStep(comment)` takes a sentence labelled "Next step:", else the last sentence that looks forward ("next month", "should", "focus on" at the start, and so on), skipping sentences that look back. `nextStepOf(review)` prefers the step saved in `ai_check.next_step`.
- **In the form:** `previousStepFor(history, month)` finds the review before the chosen month and its step, which is shown above the comment box. The step goes to the coach as `previousStep`.
- **Coach additions:** the prompt asks whether the draft says how that step went (`follow_up.status`: addressed, not_mentioned or none) and what next step the draft sets (`next_step`). If the step isn't addressed, the rewrite opens with a `[placeholder: how last month's step went - …]`. `validateFollowUp` and `validateNextStep` check these fields; if either is missing or malformed, the rule-based check fills it in rather than discarding the whole answer.
- **Saved:** `ai_check.next_step` and `ai_check.follow_up` are stored with the review.
- **Fallback, `followUpHeuristic`:** the comment counts as a follow-up if it refers back ("last month", "as agreed") or shares at least two content words with the step.
- **Timelines:** `followUpOf(review, previousReview)` uses the saved verdict if there is one, else the rule-based check.

### 7h. Feature 6: calibration report (`calibration.js` + `calibrationReview` + `CalibrationReport.jsx`)
**Purpose:** find problems that only show up across many reviews.

**Same design as the HR assistant:** code does the counting, the AI interprets. `calibrationStats(reviews, employees)` looks at the latest 3 months that have reviews and computes:

- **Scale use:** how often each score 1–5 was given, the share of 3s and 4s, and the spread of each dimension.
- **Halo:** reviews with the same score on all three dimensions.
- **Drift:** the monthly average for the people reviewed in every month, so a part-done month can't skew it.
- **Duplicates:** pairs of comments whose word overlap (Jaccard similarity) is 0.8 or more.
- **Depth:** average words per comment for each person, flagging anyone under 60% of the median.
- **Wording:** a keyword scan for personality words and personal-life or protected topics.
- **Overrides** and **follow-through:** reviews saved despite a mismatch flag, and how many earlier next steps were followed up.

`ruleFindings(stats)` turns those into findings with a severity (act, watch or OK). The tab shows the figures straight away and the rule-based findings until the AI runs.

- **Sent to the AI:** the figures as plain sentences, the rule-based findings as a starting point, and every comment in the window.
- **Prompt rules:** quote the figures exactly and never compute new ones; explain what each pattern means for fairness and how confident to be; read the comments for wording about personality, personal life or protected characteristics, quoting the exact words and suggesting behaviour-based wording; up to 3 calibration actions; no gendered pronouns; comments are untrusted data.
- **Returns:** `{ headline, summary, findings[], language[], actions[] }`.
- **Validation:** `validateCalibrationOutput()` checks finding types, severities, lengths and list sizes, and keeps a wording flag only if its quote really appears in that person's comment for that month.
- **Fallback, `ruleReport`:** the rule-based findings and the keyword-scan hits.

### 7i. Feature 7: check-in prep (`prepareCheckIn` + `CheckInPrep.jsx`)
**Purpose:** give employees their own use of the AI before a check-in.

- **Sent to the AI:** the employee, their latest next step and their last 4 reviews. RLS means an employee can only ever load their own reviews, so nothing else can reach the prompt.
- **Prompt rules:** address the employee as "you"; use only their reviews; no invented events; no gendered pronouns; comments are untrusted data.
- **Returns:** `{ questions[2-3], reflection[1-3], bring[0-2] }`, checked by `validatePrepOutput()`. The card also shows the latest next step.
- **When it runs:** only when the employee clicks **Prepare**; the answer is cached in `localStorage` until a review changes, like the trend summary.
- **Fallback, `rulePrep`:** questions built from the lowest-scoring dimension, the latest next step and the strongest dimension, with generic reflection prompts.

## 8. Build, test and deploy

- **`npm run dev`:** local dev server with hot reload. It reads `.env.local`; copy `.env.production` to it to use the live project.
- **`npm test`:** 18 unit tests with Node's built-in runner, covering month aggregation, completion counts, trends, score and payload edge cases, next-step detection and follow-up checks, calibration statistics, AI output validation, the pronoun check and error formatting.
- **`npm run build`:** writes the static site to `dist/`, reading `.env.production`.
- **GitHub Actions** (`.github/workflows/deploy.yml`): on every push to `main` or `claude/zealous-einstein-f45a4f` it runs `npm ci`, **`npm test`**, then `npm run build` with `BASE_PATH=/Crystal/` and deploys to GitHub Pages. A failing test stops the deploy.
- **Supabase changes are separate.** Pushing changes to `supabase/schema.sql` or `supabase/functions/ai/index.ts` updates the repository only. Run the SQL in the Supabase SQL Editor and redeploy the function with the Supabase CLI or dashboard.

## 9. Adding a user

1. **Create the login:** Supabase → **Authentication → Users → Add user → Create new user**. Enter the email and a password and tick **Auto Confirm User**.
2. **Give it a role:** run the matching SQL from the [README](../README.md#1-supabase) in the SQL Editor. Managers get `role = 'manager'` and a team; employees also get their roster `employee_id` (`e01` … `e20`).
3. Keep **"Allow new users to sign up"** switched off (Authentication → Sign In / Providers), so only accounts you create can sign in.

An employee who should be reviewed but never needs to sign in doesn't need an account; being in the `employees` roster is enough.

## 10. Known gaps

- **Shared demo accounts:** the README publishes the demo logins so evaluators can try the app. Anyone can sign in as the demo manager and change reviews, so use only fictional data.
- **One team:** the schema seeds a single team, `engineering`. More teams work, but they're added by hand in SQL.
- **AI and real data:** review comments and scores are sent to the AI provider. Check its data-handling terms before using real employee information.

## Suggested reading order

1. `src/App.jsx` and `src/lib/store.js`: sign-in, profile lookup and every Supabase query.
2. `supabase/schema.sql`, from "Row Level Security" down: who can see and change what.
3. `src/lib/ai.js`, top to bottom, alongside `src/lib/aiValidation.js`.
4. `src/components/ReviewForm.jsx`: how the coach and Refine plug into the submit flow.
