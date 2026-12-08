# Crystal Check-ins

A small internal tool for monthly performance check-ins for a team of 20.

- **Manager**: scores each person 1–5 on Output Quality, Attendance and Teamwork, writes a comment, and submits one review per person per month.
- **Employee**: sees their score history as a chart and a timeline of monthly feedback, with a plain-English trend summary.

Stack: React 18 + Vite, Supabase (Postgres), a free LLM API, hosted on GitHub Pages.

For a guided tour of how everything fits together, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Where AI adds value

AI sits at the three points where a manager or employee would otherwise have to do judgment work by hand:

| Feature | Where | Why it matters |
|---|---|---|
| **Feedback coach** | Manager → review form (runs automatically on submit) | Flags comments that contradict the scores (e.g. "great month!" with 2/5), extreme scores with no evidence, and vague feedback. Rates specificity and offers a rewrite that keeps the manager's facts, invents nothing (it uses `[placeholder]` instead), and ends with a next step. If a mismatch is overridden, that is stored in `ai_check` and counted on the dashboard. This improves the data at the point of entry. |
| **Trend summary + actions** | Employee dashboard (auto) and manager's employee panel | Turns months of scores and comments into a headline, a trend label, strengths, focus areas and 2–3 concrete actions grounded in what the comments actually said. Results are cached per data version. |
| **HR assistant** | Manager → "Ask HR assistant" | Plain-English questions over the whole team ("Who hasn't been reviewed this month?", "Whose scores have dropped?"). Exact counts, such as who is not yet reviewed, are computed in code and passed to the model as trusted facts, so the model writes the answer but doesn't do the arithmetic. |

Every AI feature has a deterministic fallback (rule-based checks, computed trends and lists), so the tool still works when the AI service is down. The UI always says which provider answered.

### AI provider chain
1. Supabase Edge Function `ai` (`supabase/functions/ai`), which holds a **Groq** or **Gemini** free-tier key server-side. No key ever ships to the browser.
2. If the function isn't deployed: **Pollinations**' free keyless OpenAI-compatible endpoint, called from the browser.

## Setup

### 1. Supabase
1. Create a free project at supabase.com.
2. SQL editor → run `supabase/schema.sql` (creates `reviews`, one row per employee per month, with RLS policies for this prototype).
   `supabase/ai_evaluation_schema.sql` is a separate reference schema for agent versions, evaluation datasets and runs, observations, metrics, and MLflow metadata; it is not used by the check-in UI.
3. Optional but recommended: deploy the AI proxy and set a free key.
   ```bash
   supabase functions deploy ai --no-verify-jwt --project-ref YOUR_REF
   supabase secrets set GROQ_API_KEY=... --project-ref YOUR_REF   # or GEMINI_API_KEY
   ```
4. In the app, the manager can click **Load 3 months of sample history** while the table is empty.

### 2. Run locally
```bash
cp .env.example .env.local   # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```
Without Supabase variables, the app runs in **demo mode**: data is seeded and saved in the browser's localStorage.

### 3. Hosting (GitHub Pages)
Before the first deployment, open Settings → Pages and set **Build and deployment → Source** to **GitHub Actions**. The workflow at `.github/workflows/deploy.yml` then builds and deploys on every push.
The production Supabase URL and publishable key live in `.env.production`. The publishable key is meant to be public; RLS controls access.

## Logins (hardcoded)
Every password is `demo`.
- Manager: `alex`
- Employees: first name in lower case, e.g. `priya`, `marcus`, `sofia`, `daniel`, `amara`, `liam`, `hana`, `noah`, `isabel`, `ethan`, `zara`, `lucas`, `mei`, `omar`, `grace`, `ravi`, `chloe`, `jonas`, `aisha`, `tom`.

## Data model
`reviews`: `employee_id`, `employee_name`, `manager_id`, `manager_name`, `period` (YYYY-MM), `output_quality`, `attendance`, `teamwork` (1–5), `overall` (generated average), `comment`, `ai_check` (coach verdict), `created_at`, `updated_at`. Unique on `(employee_id, period)`: re-submitting a month updates that review.

## Prototype limits
- Logins are hardcoded and the anon key can read/write all reviews. For production, use Supabase Auth and RLS by `auth.uid()` so employees can only read their own rows.
- Sample names and review history are fictional.
