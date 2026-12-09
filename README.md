# Crystal Check-ins

A small internal tool for monthly performance check-ins for a team of 20.

- **Manager**: scores each person 1–5 on Output Quality, Attendance and Teamwork, writes a comment, and submits one review per person per month.
- **Employee**: sees their score history as a chart and a timeline of monthly feedback, with a plain-English trend summary.

Stack: React 18 + Vite, Supabase (Postgres), a free LLM API, hosted on GitHub Pages.

For a guided tour of how everything fits together, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Try it

**Live app:** https://trijitadhikary.github.io/Crystal/

| Role | Email | Password | What you'll see |
|---|---|---|---|
| Manager | `alex@crystal-demo.test` | `demo1234` | Team dashboard, the 1–5 review form with the AI coach, AI trend summaries, and the HR assistant |
| Employee | `priya@crystal-demo.test` | `demo1234` | Priya Shah's own score history, timeline and AI trend summary |

These are shared demo accounts with fictional sample data. Anyone with this README can sign in with them, so don't enter real employee information.

## Where AI adds value

AI supports review quality, manager writing, employee trends and team questions:

| Feature | Where | Why it matters |
|---|---|---|
| **Feedback coach** | Manager → review form (runs automatically on submit) | Flags comments that contradict the scores (e.g. "great month!" with 2/5), extreme scores with no evidence, and vague feedback. Rates specificity and offers a rewrite that keeps the manager's facts, invents nothing (it uses `[placeholder]` instead), and ends with a next step. If a mismatch is overridden, that is stored in `ai_check` and counted on the dashboard. This improves the data at the point of entry. |
| **Feedback refinement** | Manager → review form | A separate action polishes the manager's actual draft without adding facts. The manager reviews the suggestion and chooses whether to apply it; saving then runs a fresh coach check. |
| **Trend summary + actions** | Employee dashboard (auto) and manager's employee panel | Turns months of scores and comments into a headline, a trend label, strengths, focus areas and 2–3 concrete actions grounded in what the comments actually said. Results are cached per data version. |
| **HR assistant** | Manager → "Ask HR assistant" | Plain-English questions over the whole team ("Who hasn't been reviewed this month?", "Whose scores have dropped?"). Exact counts, such as who is not yet reviewed, are computed in code and passed to the model as trusted facts, so the model writes the answer but doesn't do the arithmetic. |

The coach, trend summary and HR assistant have deterministic fallbacks when AI is unavailable. Feedback refinement instead reports an error so a manager can keep editing the original draft. The UI identifies which provider answered.

### AI provider chain
1. Authenticated Supabase Edge Function `ai` (`supabase/functions/ai`), which holds any **Groq** or **Gemini** free-tier key server-side and falls back to **Pollinations**. No review content or provider key is sent directly from the browser.
2. If the function isn't deployed, coach/trend/HR features use their deterministic fallbacks; feedback refinement reports an error.

AI prompts contain review text and scores and are sent to the configured AI provider. Confirm the provider's data-handling terms and your organization's policy before using real employee information.

## Setup

### 1. Supabase
1. Create a free project at supabase.com.
2. SQL editor → run `supabase/schema.sql`. It creates the team, employee roster, profiles and reviews tables, migrates existing review rows to the seeded team where possible, and replaces prototype policies with role/team-scoped RLS.
   `supabase/ai_evaluation_schema.sql` is a separate reference schema for agent versions, evaluation datasets and runs, observations, metrics, and MLflow metadata; it is not used by the check-in UI.
3. In Authentication → Users, invite or create accounts for the manager and each employee. Disable public sign-ups; accounts must be provisioned by an administrator.
4. Add each account to `public.profiles` using its Auth email. Example manager:
   ```sql
   insert into public.profiles (user_id, role, team_id, display_name)
   select id, 'manager', 'engineering', 'Alex Morgan'
   from auth.users where email = 'manager@example.com'
   on conflict (user_id) do update
   set role = excluded.role, team_id = excluded.team_id,
       employee_id = null, display_name = excluded.display_name;
   ```
   Example employee (repeat with each real email and employee ID):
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
   The employee profile's `team_id` is checked against the employee roster. Never allow users to choose their own role or team.
5. Optional: deploy the AI proxy and set a free provider key.
   ```bash
   supabase functions deploy ai --project-ref YOUR_REF
   supabase secrets set GROQ_API_KEY=... --project-ref YOUR_REF   # or GEMINI_API_KEY
   ```
   Keep JWT verification enabled; the app sends the signed-in user's access token.
6. A manager can load sample review history for their team when it has no reviews.

### 2. Run locally
```bash
Copy-Item .env.example .env.local   # set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```
The app requires Supabase Auth and a provisioned profile; it does not fall back to local demo accounts or browser-stored reviews.

### 3. Hosting (GitHub Pages)
Before the first deployment, open Settings → Pages and set **Build and deployment → Source** to **GitHub Actions**. The workflow at `.github/workflows/deploy.yml` then builds and deploys on every push.
The production Supabase URL and publishable key live in `.env.production`. The publishable key is meant to be public; RLS controls access.

### 4. Tests
```bash
npm test
npm run build
```

## Data model
`profiles` maps each Supabase Auth user to a provisioned role and team; employee profiles also map to one employee roster row. `reviews` contains `employee_id`, `employee_name`, `manager_id` (Auth user ID), `manager_name`, `team_id`, `period` (YYYY-MM), three 1–5 scores, generated `overall`, `comment`, `ai_check`, and timestamps. Unique on `(employee_id, period)`: a manager's resubmission updates the existing monthly review.

## Authorization
- Employees can read only their own reviews and roster record. Managers can read and write reviews and roster records only for their assigned team.
- Profile writes are not exposed to the client; provision roles and team membership through an administrator account.
- The browser's Supabase publishable key is public by design. Database permissions and RLS enforce authorization.
- Existing demo reviews for seeded employee IDs are assigned to `engineering` by the schema migration. Legacy rows for unknown employee IDs remain unscoped and are not visible through RLS.
- Sample roster names and review history are fictional.
