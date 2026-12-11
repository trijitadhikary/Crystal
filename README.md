# Crystal Check-ins

A small internal tool for monthly performance check-ins for a team of about 20 people.

- **Manager:** scores each person 1–5 on Output Quality, Attendance and Teamwork, writes a comment, and submits one review per person per month. A calibration report checks all their reviews for fairness.
- **Employee:** sees their own score history as a chart and a timeline of monthly feedback, with a plain-English trend summary and each month's next step and whether it was followed up.

**Stack:** React 18 + Vite, Supabase (Auth, Postgres with Row Level Security, an Edge Function), a free LLM API (Groq), hosted on GitHub Pages.

For a guided tour of how everything fits together, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
The submission report is in [docs/SUBMISSION.md](docs/SUBMISSION.md).
For end-user instructions and a technical reference in one document, see [docs/TECHNICAL_DOCS_AND_USER_GUIDE.md](docs/TECHNICAL_DOCS_AND_USER_GUIDE.md).

## Try it

**Live app:** https://trijitadhikary.github.io/Crystal/

| Role | Email | Password | What you'll see |
|---|---|---|---|
| Manager | `alex@crystal-demo.test` | `demo1234` | Team dashboard, the 1–5 review form with the AI coach and "Refine feedback", AI trend summaries, the calibration report and the HR assistant |
| Employee | `priya@crystal-demo.test` | `demo1234` | Priya Shah's own score history, timeline with next steps, AI trend summary and check-in prep |
| Employee (scores falling) | `daniel@crystal-demo.test` | `demo1234` | Daniel Kim: overall 3.7 → 2.7, an attendance next step that keeps slipping, and a "declining" trend summary with focus areas |

The sign-in page also lists these accounts with one-click **Sign in as…** buttons (`src/lib/demoAccounts.js`; empty that list to hide them). These are shared demo accounts with fictional sample data. Anyone with this README can sign in with them, so don't enter real employee information.

## Where AI adds value

| Feature | Where | Why it matters |
|---|---|---|
| **Feedback coach** | Manager → review form; runs automatically on submit | Flags comments that contradict the scores (e.g. "great month!" with 2/5), extreme scores with no evidence, and vague feedback. Rates specificity and offers a rewrite that keeps the manager's facts and invents nothing: missing details become `[placeholder: …]` slots. If the manager overrides a flag, that's stored in `ai_check` and counted on the dashboard. |
| **Next-step follow-through** | Review form, timelines, calibration report | Each review should end with one next step. Next month the form shows that step above the comment, and the coach checks the new comment says how it went; if not, its rewrite opens with a placeholder for it. The step and the verdict are saved in `ai_check`, and both timelines show each month's step and whether the following review followed it up. This turns separate monthly notes into one ongoing conversation. |
| **Calibration report** | Manager → "Calibration" | Looks across the last 3 months of reviews for problems no single review shows: scores bunched in the middle, the same score on all three dimensions, the average creeping up for the same people, near-identical comments, people getting much less written feedback, overridden flags, and next steps nobody followed up. The numbers are computed in code; the AI explains what they mean, reads every comment for wording about personality or personal life, and suggests better wording. A wording flag is shown only if its quote really appears in that comment. |
| **Refine feedback** | Manager → review form | A separate button that polishes the manager's own draft for clarity and tone without adding facts. The manager chooses whether to apply it, and the coach checks the new text again before saving. |
| **Trend summary + actions** | Employee dashboard (automatic) and the manager's employee panel (on request) | Turns months of scores and comments into a headline, a trend label, strengths, focus areas and 2–3 concrete actions grounded in what the comments said. Cached until the data changes. |
| **Check-in prep** | Employee dashboard → "Get ready for your next check-in" | From the employee's own reviews only, suggests 2–3 questions to ask their manager, prompts to reflect on their latest next step, and the kind of evidence to bring. Gives the employee role its own use of the AI. Cached until the reviews change. |
| **HR assistant** | Manager → "Ask HR assistant" | Plain-English questions about the team ("Who hasn't been reviewed this month?", "Whose scores have dropped?"). Exact counts are computed in code and handed to the model as trusted facts, so the model writes the answer but doesn't do the arithmetic. |

Every AI answer is checked before it's shown. If the AI is unavailable or returns something malformed, the coach, trend summary, calibration report and HR assistant fall back to rule-based answers, and the screen says so. Refine feedback shows an error instead, so the manager keeps their original draft. Each answer shows which provider produced it.

### How AI requests travel
1. The app sends every AI request, with the user's sign-in token, to the Supabase Edge Function `ai` (`supabase/functions/ai`). The browser never calls an AI provider directly.
2. The function tries **Groq** first (key stored as a Supabase secret), then **Gemini** if a key is set, then **Pollinations**, a free keyless model that's heavily rate-limited.

Review comments and scores are sent to the AI provider. Check its data-handling terms and your organization's policy before using real employee information.

## Setup

### 1. Supabase
1. Create a free project at supabase.com.
2. In the **SQL Editor**, run `supabase/schema.sql`. It creates the `teams`, `employees`, `profiles` and `reviews` tables, seeds one team (`engineering`) with a 20-person roster, and adds the Row Level Security rules.
   `supabase/ai_evaluation_schema.sql` is a separate reference schema for evaluating AI agents; the app doesn't use it.
3. Turn off public sign-ups: **Authentication → Sign In / Providers →** switch off "Allow new users to sign up". Only accounts you create should be able to sign in.
4. Create each login in **Authentication → Users → Add user → Create new user**, with **Auto Confirm User** ticked.
5. Give each login a role in the SQL Editor.

   Manager:
   ```sql
   insert into public.profiles (user_id, role, team_id, display_name)
   select id, 'manager', 'engineering', 'Alex Morgan'
   from auth.users where email = 'manager@example.com'
   on conflict (user_id) do update
   set role = excluded.role, team_id = excluded.team_id,
       employee_id = null, display_name = excluded.display_name;
   ```
   Employee (change the email and the roster ID; `e01` is Priya Shah, `e02` Marcus Lee, and so on to `e20`):
   ```sql
   insert into public.profiles (user_id, role, team_id, employee_id, display_name)
   select u.id, 'employee', e.team_id, e.id, e.name
   from auth.users u
   join public.employees e on e.id = 'e01'
   where u.email = 'priya@example.com'
   on conflict (user_id) do update
   set role = excluded.role, team_id = excluded.team_id,
       employee_id = excluded.employee_id, display_name = excluded.display_name;
   ```
   The database refuses an employee profile whose team doesn't match that person's team in the roster. Employees who never need to sign in don't need a login: being in the roster is enough for the manager to review them.
6. Deploy the AI function and set a free provider key:
   ```bash
   supabase functions deploy ai --project-ref YOUR_REF
   ```
   ```bash
   supabase secrets set GROQ_API_KEY=... --project-ref YOUR_REF
   ```
   Use `GEMINI_API_KEY` instead of, or as well as, `GROQ_API_KEY` if you prefer Gemini. The function checks every request with Supabase Auth and only answers signed-in users. You can also deploy it without the CLI: paste `supabase/functions/ai/index.ts` into **Edge Functions → ai → Code** and click **Deploy**.
7. Sign in as the manager. If the team has no reviews yet, click **Load 3 months of sample history**.

### 2. Run locally
```bash
npm install
```
```bash
copy .env.production .env.local
```
```bash
npm run dev
```
On macOS or Linux, use `cp` instead of `copy`. `.env.local` points the local app at the live Supabase project, so anything you save locally appears on the website too. To use a different project, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` (see `.env.example`).

### 3. Hosting (GitHub Pages)
Before the first deployment, open the repository's **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**. The workflow at `.github/workflows/deploy.yml` then runs the tests, builds and deploys on every push to `main` or `claude/zealous-einstein-f45a4f`. If a test fails, nothing is deployed.

The production Supabase URL and publishable key live in `.env.production`. The publishable key is meant to be public; Row Level Security controls what each user can do.

Pushing changes to `supabase/schema.sql` or `supabase/functions/ai/index.ts` doesn't update Supabase. Run the SQL in the SQL Editor and redeploy the function separately.

### 4. Tests
```bash
npm test
```
```bash
npm run build
```

## Data model
- **`teams`:** one row per team.
- **`employees`:** the roster: `id`, `name`, `title`, `team_id`.
- **`profiles`:** links each Supabase Auth user to a `role` (`manager` or `employee`) and a `team_id`; employee profiles also link to one `employee_id`.
- **`reviews`:** one row per employee per month: `employee_id`, `employee_name`, `manager_id` (the manager's Auth user ID), `manager_name`, `team_id`, `period` (`YYYY-MM`), the three 1–5 scores, a generated `overall` average, `comment` (10–5,000 characters), `ai_check` (the coach's verdict) and timestamps. Unique on `(employee_id, period)`: resubmitting a month updates that month's review.

## Who can see and change what
- **Managers** read the roster and every review for their own team, and create or update reviews for employees on that team, always under their own user ID.
- **Employees** read only their own roster entry and their own reviews.
- **Signed-out visitors** can't read anything.
- **Roles and teams** are set only by an administrator in Supabase. The app can read your own profile but can't change any.
- The browser's Supabase publishable key is public by design; the database's Row Level Security rules enforce all of the above.
- Sample roster names and review history are fictional.
