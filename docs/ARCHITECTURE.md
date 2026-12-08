# Crystal Check-ins: Architecture

How the whole project fits together, in the order a request flows through it.

## 1. The big picture

```
 Browser (React app, hosted on GitHub Pages)
   │
   ├── reads/writes reviews ──► Supabase Postgres  (table: reviews)
   │
   └── AI requests ──► Supabase Edge Function "ai" ──► Groq (your key)
                          │                             └─ if that fails: Gemini (if a key is set), then Pollinations
                          └─ if the function itself is missing: Pollinations straight from the browser
```

- There's no backend server of your own. The site is static files, and all server-side work is in Supabase: the database and one small function.
- The Groq key lives only in Supabase secrets. It never reaches the browser.

## 2. Files and what each one does

| File | Role |
|---|---|
| `index.html`, `src/main.jsx` | Entry point. Loads the Geist font and mounts React. |
| `src/App.jsx` | Top-level shell: header, sign out, demo-mode banner, and choosing the screen by role. |
| `src/lib/users.js` | Hardcoded users: 1 manager and 20 employees. Password `demo`. |
| `src/lib/dates.js` | Month helpers. A review month is stored as `"YYYY-MM"`. |
| `src/lib/store.js` | **Data layer.** Talks to Supabase, or to localStorage in demo mode. |
| `src/lib/seed.js` | Generates 3 months of realistic sample reviews. |
| `src/lib/ai.js` | **All AI logic.** Provider chain, the 3 features, and their rule-based fallbacks. |
| `src/components/Login.jsx` | Login form plus quick-pick buttons. |
| `src/components/ManagerDashboard.jsx` | Manager screen: stats, roster, employee panel, and HR tab. |
| `src/components/ReviewForm.jsx` | The 1–5 scoring form with the AI coach. |
| `src/components/EmployeeDashboard.jsx` | Employee screen: stats, chart, AI summary, and timeline. |
| `src/components/Timeline.jsx`, `TrendChart.jsx` | Shared timeline list and SVG line chart. |
| `src/components/useTrend.js` | Hook that fetches and caches the AI trend summary. |
| `src/components/HRAssistant.jsx` | Question box for the HR assistant. |
| `src/components/Bits.jsx` | Small UI pieces: score pips, coloured score badge, change arrows, trend card. |
| `supabase/schema.sql` | The database table and its security policies. |
| `supabase/functions/ai/index.ts` | The edge function that holds the AI key. |
| `.github/workflows/deploy.yml` | Builds and deploys to GitHub Pages on every push. |
| `.env.production` | Supabase address and public key baked into the build. |

`supabase/ai_evaluation_schema.sql` is a separate reference schema for evaluating AI agents. The app doesn't use it.

## 3. Login (`users.js`, `Login.jsx`, `App.jsx`)

- `findUser(username)` looks up the hardcoded list. If the password equals `"demo"`, `onLogin(user)` stores the user in React state.
- `App.jsx` saves the username in `sessionStorage`, so a page refresh keeps you signed in until the tab closes.
- `user.role` decides the screen: `'manager'` shows `<ManagerDashboard>`, `'employee'` shows `<EmployeeDashboard>`.
- This is deliberately not real authentication, as the brief allowed. Anyone can pick any user.

## 4. The database (`supabase/schema.sql`)

There's one table, `reviews`, with **one row per employee per month**:

- **Identity:** `employee_id`, `employee_name`, `manager_id`, `manager_name`.
- **Month:** `period`, as `'2026-12'`. A check constraint enforces the format.
- **Scores:** `output_quality`, `attendance`, `teamwork`, each constrained to 1–5.
- **`overall`:** a generated column, the average of the three, computed by Postgres so it can never drift.
- **`comment`:** the manager's written feedback.
- **`ai_check`:** JSON holding the AI coach's verdict at submit time.
- **Timestamps:** `created_at` and `updated_at`.
- **Uniqueness:** `unique (employee_id, period)` means submitting again for the same month updates that review instead of adding a second row.

Row Level Security is on, with policies that let the public key read, insert and update. That's acceptable for a prototype with fake logins. In production you'd use Supabase Auth so employees can read only their own rows.

## 5. Data layer (`store.js`)

```js
export const supabase = URL && KEY ? createClient(URL, KEY) : null;
export const backend = supabase ? 'supabase' : 'local';
```

- `URL` and `KEY` come from `.env.production` (or your `.env.local`). Vite inlines any `VITE_*` variable into the build.
- **`listReviews()`** selects every review sorted by month. There are about 80 rows, so loading everything and filtering in the browser is simpler than writing per-screen queries.
- **`saveReview()`** calls `.upsert(..., { onConflict: 'employee_id,period' })`, which inserts a new row or updates that month's review.
- **Demo mode:** if no Supabase variables are set, the same functions read and write `localStorage`, seeded from `seed.js`. That's why the app works without a database, and why the orange banner appears without `.env.local`.

`seed.js` gives each employee a "story": starting scores plus a monthly drift. For example, Daniel declines, Hana improves, and Sofia stays steady. It builds a comment from phrases that match each score, so the trend summaries and "who's declining?" answers have something real to find. Even-indexed employees already have a review for the current month; odd-indexed ones don't, which is why the dashboard starts at 10 of 20 reviewed.

## 6. Manager dashboard (`ManagerDashboard.jsx`)

When it loads, it calls `listReviews()` once and derives everything from that list:

- **Header:** "X of 20 reviewed for <month>" plus a progress bar.
- **Four stat tiles:** still to review, team average versus last month, people who dropped 0.5 or more, and reviews submitted despite an AI mismatch flag. Clicking a tile filters the roster.
- **Roster** (left): search box, filters (All / Not reviewed / Declining), and each person's latest overall score, change since the previous review, and Done/To do status.
- **Employee panel** (right, `EmployeeDetail`): the review form, the AI trend summary, a chart and past reviews.
- **"Ask HR assistant" tab:** the question box.

The calculations live in `teamFacts()` in `ai.js`. It works out who has a review for the current month and, for each person, their latest review and change from the previous one. The dashboard and the HR assistant both use it, so they always agree.

## 7. Review form and AI coach (`ReviewForm.jsx`)

**Input:**
- A month picker covers the current month and the two before it. A ✓ marks months that already have a review.
- Each of the three dimensions is a radio group of five segments with labels from "Well below" to "Exceptional".
- If the chosen month already has a review, the form loads it, so you're editing rather than creating.

**What happens on Submit:**
1. **Validation:** all three scores must be set, and the comment must be at least 10 characters.
2. **Coach check:** if the coach hasn't run, or the text or scores changed since it ran (`stale`), it calls `coachReview()` automatically.
3. **Mismatch:** if the result is `alignment: "mismatch"`, saving stops with a warning and a **Submit anyway** button. The manager can fix the review or override.
4. **Save:** `saveReview()` stores the review together with the coach verdict in `ai_check`, including `overridden: true` when the manager ignored a flag. That's what feeds the "Submitted despite AI mismatch flag" tile.
5. **Refresh:** `onSaved` reloads the data, so the roster and stats update straight away.

The coach panel shows the verdict, a flag for each mismatched dimension, the specific issues it found, a specificity score out of 5, and the suggested rewrite with a **Use this text** button.

## 8. The AI layer (`ai.js`)

### The provider chain: `chat(messages, { json })`

1. **`viaProxy`** POSTs to `https://<project>.supabase.co/functions/v1/ai`. If the function returns 404 (not deployed), the app skips it for 30 seconds (`PROXY_RETRY_DELAY`). Other errors, such as a provider rate limit, don't trigger that pause, so the next request tries the function again.
2. **`viaPollinations`** is the fallback: a free, keyless model called directly from the browser.

`json: true` asks the model for strict JSON output. `parseJson()` then pulls out the first `{...}` block, in case the model adds extra text around it.

### The edge function (`supabase/functions/ai/index.ts`)

- It builds a list of attempts: Groq models (`openai/gpt-oss-120b` first, then two Llama models), then Gemini models if `GEMINI_API_KEY` is set, then Pollinations. The first one that answers wins, and the response includes a `provider` label that the UI shows as "via Groq · …".
- **Input guards:** it accepts at most 20 messages and 60,000 characters, so nobody can use it as a free general-purpose AI relay.
- It sends CORS headers so the browser is allowed to call it, and it's deployed with `verify_jwt: false` because the app has no real sign-in.
- Secrets it reads: `GROQ_API_KEY`, `GEMINI_API_KEY`, and optionally `GROQ_MODEL` / `GEMINI_MODEL` to override the first model tried.

### Feature 1: feedback coach (`coachReview`)

- **Prompt input:** the employee, this month's three scores, the draft comment, and up to 3 previous reviews.
- **The prompt asks for two judgments:**
  - **Alignment:** praise next to a score of 2 or less, criticism next to 4 or more, or an extreme score (≤2 or 5) with no supporting evidence.
  - **Specificity:** named work, observable behaviour, impact, and a next step.
- **Rewrite rules:**
  - Use only facts from this month's draft. Earlier reviews are context for judging consistency, never a source of facts.
  - Put every missing detail in a `[placeholder: what to add]` slot.
  - Write in the third person using the first name, with no gendered pronouns.
- **Returns:** `{alignment, mismatches[], specificity, issues[], rewrite}`.
- **Fallback, `heuristicCheck`:** counts positive and negative words with regular expressions and compares them with the average score. It also flags comments under 15 words and comments that mention no concrete work item.

### Feature 2: trend summary (`summariseTrend`, `useTrend.js`)

- It sends the last 6 reviews and gets back `{trend, headline, summary, strengths, focus, actions}`.
- **Caching:** `useTrend` keys the result on a "version" string made from each review's month and updated time, and stores it in `localStorage`. Opening the same page again costs no AI call. Any new or edited review changes the version, so a fresh summary is generated.
- On the employee's own page it runs automatically. In the manager panel it runs only when the manager clicks **Summarise**, so clicking through 20 people doesn't fire 20 AI calls.
- **Fallback, `heuristicTrend`:** compares the first and last overall scores (a change of 0.5 or more counts as improving or declining) and names the strongest and weakest dimensions.

### Feature 3: HR assistant (`askHR`)

- The system prompt includes the roster, **every review as one compact line each**, and **facts computed in code**: how many were reviewed this month and exactly who wasn't.
- This split is the key design choice. Code handles counting and listing exactly; the model handles reading comments, comparing people and phrasing the answer. That avoids the classic mistake where an AI miscounts or misses someone in "who hasn't been reviewed?".
- **Rules in the prompt:** name people, give numbers, stay under 150 words, say so when the data can't answer, and never speculate about health or personal life.
- **Fallback:** if AI is down, it still answers the reviewed / not-reviewed part from the computed facts.
- `HRAssistant.jsx` renders the answer as plain text, turning lines that start with `-` into bullet points. It never inserts HTML, so a model's output can't inject markup into the page.

## 9. Employee dashboard (`EmployeeDashboard.jsx`)

It filters all reviews to the signed-in employee, sorted oldest first, then shows:
- **Stat tiles:** latest overall score, plus the average for each dimension.
- **`TrendChart`:** an SVG line chart drawn at real pixel size. A `ResizeObserver` redraws it when the window resizes. The thick orange line is the overall score; the thin lines are the three dimensions.
- **AI trend card.**
- **`Timeline`:** newest review first, showing the overall badge, change versus the previous month, pips for each dimension, the comment, the manager's name and the date.

## 10. Styling (`styles.css`)

- One hand-written stylesheet with no UI library.
- Colours are CSS variables using `light-dark()`, so the app follows the system's light or dark mode.
- Scores always use the same colours, from 1 (red) through 3 (grey) to 5 (deep blue).
- Breakpoints at 900px and 600px stack the layout for tablets and phones.

## 11. Build and deploy

- `npm run dev` starts Vite's dev server with hot reload. It reads `.env.local` (copy it from `.env.production` to use the live database).
- `npm run build` writes static files to `dist/` and reads `.env.production`.
- **GitHub Actions** (`deploy.yml`): on every push to `main` or the `claude/...` branch it runs `npm ci` and `npm run build`. It sets `BASE_PATH=/Crystal/` so asset links work under `github.io/Crystal/`, uploads `dist/`, and runs `deploy-pages`.

## 12. Prototype limits

- Logins are hardcoded, and the public key can read and write all reviews. For production, switch to Supabase Auth and restrict rows with RLS by `auth.uid()`.
- The Supabase address and public key are visible in the site's JavaScript. That's normal for this kind of key; security comes from RLS, not from hiding the key.
- Sample names and review history are fictional.

## Suggested reading order

1. `src/lib/ai.js`, top to bottom: the heart of the project.
2. `src/components/ReviewForm.jsx`: how the coach plugs into the submit flow.
3. `src/components/ManagerDashboard.jsx`: how everything is derived from one list of reviews.
