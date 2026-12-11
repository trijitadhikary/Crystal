# Crystal Check-ins: Technical Docs & User Guide

Crystal Check-ins is a small internal tool for monthly performance reviews. Managers score employees on Output Quality, Attendance and Teamwork, then write feedback. Employees can view their own review history and trend summary.

- **Live app:** https://trijitadhikary.github.io/Crystal/
- **Architecture deep dive:** [ARCHITECTURE.md](./ARCHITECTURE.md)
- **Project setup and demo logins:** [README.md](../README.md#try-it)

## User guide

### Sign in

Use the email and password supplied by your administrator. To try the prototype, use the **Demo accounts** box under the form: **Sign in as Alex** opens the manager view, and **Sign in as Priya** and **Sign in as Daniel** open the employee view for someone doing well and someone whose scores are falling. Accounts are provisioned by an administrator; public sign-up is disabled. Your role and team assignment determine which dashboard appears.

If you forget your password:

1. Select **Forgot password?** on the sign-in form.
2. Enter your account email and request a reset link.
3. Follow the link from your email. The app opens a form to set and confirm a new password of at least eight characters.
4. Sign in with the new password.

The reset email is sent by Supabase. If it never arrives, ask your administrator: see *Email delivery* in the administrator guide.

If sign-in succeeds but the app reports that your account has no valid team role, contact the administrator. The Auth account must have a matching row in `public.profiles`.

### Manager workflow

1. Sign in with a manager account.
2. Use the team dashboard to see monthly completion, team averages, employees whose scores have declined, and reviews submitted despite an AI mismatch warning.
3. Search or filter the roster, then select an employee.
4. Choose the review month. The form offers the current month and previous two months. An existing review for a month is loaded for editing.
5. Score Output Quality, Attendance and Teamwork from 1 to 5. Add a comment of at least 10 characters. If the previous review set a next step, it appears above the comment box: say how it went, and end the comment with a new next step.
6. Optionally select **Refine feedback** to request a clearer version of your draft. Review it and choose whether to use it; the feature does not save automatically.
7. Select **Check with AI coach** or submit the review. The coach checks consistency, specificity, and whether the comment follows up last month's next step and sets a new one. If it flags a mismatch, review the warning and either adjust the scores/comment or explicitly select **Submit anyway**.
8. Submit or update the review. The dashboard refreshes after saving. Only one review per employee per month is stored; submitting again updates that month.
9. Select **Calibration** to check the last 3 months of your reviews for patterns such as bunched or copied scores, near-identical comments, rising averages and next steps nobody followed up. The figures appear immediately; select **Run AI calibration review** for an explanation of each one, suggested actions and a read of the wording of every comment.
10. Select **Ask HR assistant** to ask questions about your team's roster and reviews. The assistant only receives data available to your manager account.

If there are no reviews yet, the manager dashboard offers **Load 3 months of sample history**. This inserts fictional demo reviews without replacing existing rows. Use this only when sample data is appropriate for the project.

### Employee workflow

1. Sign in with an employee account.
2. The employee dashboard shows that employee's own review history, score averages, chart, timeline and trend summary. Each timeline entry shows the next step that month's review set, and whether the following review followed up the one before it.
3. Select **Prepare** under **Get ready for your next check-in** for 2–3 questions to ask your manager, prompts to reflect on your latest next step, and evidence to bring. It uses only your own reviews.
4. Employees cannot create or edit reviews in the app.

### Privacy and AI

Review comments and scores are sent to the configured AI provider through the Supabase Edge Function when AI features are used. Do not enter real employee information unless your organization has reviewed the provider's data-handling terms and approved that use. AI output can be wrong; managers remain responsible for review content and decisions.

The coach, trend summary, calibration report, check-in prep and HR assistant can fall back to rule-based output when the AI service is unavailable. Feedback refinement reports an error instead and leaves the original draft unchanged. The UI identifies the provider used.

## Administrator guide

### Provision a user

1. In Supabase, go to **Authentication → Users → Add user**. Choose **Create new user** to set a password yourself and tick **Auto Confirm User**, or choose **Send invitation** to let the user set their own password from an email.
2. Keep public sign-ups disabled so users cannot select their own role or team.
3. In the SQL Editor, link the Auth user to a profile. Use the account's exact email.

Manager example:

```sql
insert into public.profiles (user_id, role, team_id, display_name)
select id, 'manager', 'engineering', 'Alex Morgan'
from auth.users
where email = 'manager@example.com'
on conflict (user_id) do update
set role = excluded.role,
    team_id = excluded.team_id,
    employee_id = null,
    display_name = excluded.display_name;
```

Employee example (`e01` is Priya Shah; the seed roster runs from `e01` to `e20`, and `public.employees` lists anyone added since):

```sql
insert into public.profiles (user_id, role, team_id, employee_id, display_name)
select u.id, 'employee', e.team_id, e.id, e.name
from auth.users u
join public.employees e on e.id = 'e01'
where u.email = 'priya@example.com'
on conflict (user_id) do update
set role = excluded.role,
    team_id = excluded.team_id,
    employee_id = excluded.employee_id,
    display_name = excluded.display_name;
```

The database validates that an employee's profile team matches the roster entry. An employee who is reviewed but does not need to use the app does not need an Auth account.

### Initial Supabase setup

For a new project:

1. Run [`supabase/schema.sql`](../supabase/schema.sql) in the Supabase SQL Editor. It creates/seeds the team and roster, creates the profile and review tables, and configures the RLS policies.
2. Create Auth users, provision their profiles as above, and disable public sign-ups.
3. In **Authentication → URL Configuration**, set **Site URL** to `https://trijitadhikary.github.io/Crystal/` and add it, plus `http://localhost:5173/` for local development, under **Redirect URLs**. Password-reset links return to these addresses; any other address falls back to the Site URL.
4. Deploy the `ai` Edge Function and configure a provider secret if AI features are required. Pushing the function source does not deploy it:

   ```sh
   supabase functions deploy ai --project-ref YOUR_PROJECT_REF
   supabase secrets set GROQ_API_KEY=YOUR_KEY --project-ref YOUR_PROJECT_REF
   ```

   `GEMINI_API_KEY` may also be configured. Keep provider keys in Supabase secrets, never in frontend source or environment variables bundled into the site. Without the CLI, paste `supabase/functions/ai/index.ts` into **Edge Functions → ai → Code** and click **Deploy**.

   The function asks Supabase Auth to confirm every request comes from a signed-in user. Supabase's own **Verify JWT** setting isn't enough on its own, because the public publishable key passes it. Keeping public sign-ups disabled matters here too: a self-registered account would count as signed in.

### Email delivery

Supabase's built-in email service is meant for testing: it has a low hourly limit and only delivers to addresses on your Supabase team. Password resets and invitations for other users need a custom SMTP provider (**Authentication → Emails → SMTP Settings**). The demo accounts use `.test` addresses, which can't receive email at all, so reset their passwords from **Authentication → Users** instead.

Do not rerun the complete schema on a live project as a routine troubleshooting step. Review the SQL and current database state first, and back up important data before migrations.

## Technical reference

### Application flow

1. The React app creates a Supabase client from `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
2. Supabase Auth handles email/password sign-in and stores the user session in the browser.
3. `src/App.jsx` listens for auth-state changes and calls `getProfile()` in `src/lib/store.js`.
4. The profile's role determines which dashboard is rendered. Employee profiles also resolve the associated roster row.
5. The dashboards request data with explicit team/employee filters. These filters are for query clarity; database RLS is the security boundary.
6. Manager review writes use an upsert on `(employee_id, period)`. The schema validates scores, date format, comment length, employee/team relationships and manager permissions.

### Data model

| Table | Purpose |
|---|---|
| `teams` | Team records; the seed team is `engineering`. |
| `employees` | Roster with employee ID, name, title and team. The seed roster has 20 fictional employees. |
| `profiles` | Maps an Auth user ID to `manager` or `employee`, a team, display name and optional employee ID. |
| `reviews` | One employee review per month, with three scores, generated overall score, comment, AI check metadata and timestamps. |

The database has a unique constraint on `(employee_id, period)`. The `overall` value is generated from the three scores. Review periods use `YYYY-MM`; comments must be 10–5,000 characters.

### Access control

RLS is enabled on the application tables:

- Signed-out users cannot read or write application data.
- Managers can read their own team's roster and reviews, and insert/update reviews for employees on that team using their own Auth user ID as `manager_id`.
- Employees can read their own profile, roster entry and reviews only.
- App users cannot modify profiles, teams or roster rows. Administrators provision users and roles in Supabase.

The `private` schema contains security-definer helper functions used by policies to resolve the current user's role, team and employee ID. The browser's Supabase publishable key is public by design; access control must remain in RLS and server-side function checks.

### AI request flow

`src/lib/ai.js` sends AI requests to the Supabase Edge Function at `/functions/v1/ai`, using the current session's access token. The browser does not call the model provider directly.

The function validates its input, verifies the signed-in user and tries configured providers in order: Groq, Gemini (if configured), then Pollinations. Provider API keys are stored as Supabase secrets. The response includes generated text and provider metadata.

| Feature | Behavior |
|---|---|
| Feedback coach | Checks score/comment alignment per dimension, specificity, and follow-through on the previous review's next step, and suggests a rewrite with `[placeholder]` slots for missing details. Runs automatically on submit. Saves the next step and the follow-up verdict in `ai_check`. Falls back to rule-based checks. |
| Feedback refinement | Polishes a manager draft without adding facts. Reports an error if AI is unavailable, leaving the draft unchanged. |
| Trend summary | Summarizes an employee's last 6 reviews. Runs automatically for employees and on request for managers, and is cached locally until a review changes. Falls back to a computed trend. |
| Calibration report | Statistics over the last 3 months of reviews are computed in code (`calibration.js`); the AI explains them, suggests actions and reviews comment wording. Wording flags whose quote isn't in the comment are dropped. Falls back to rule-based findings and a keyword scan. |
| Check-in prep | Employee-side questions, reflection prompts and evidence to bring, from the employee's own last 4 reviews. Runs on request and is cached until a review changes. Falls back to rule-based questions (`checkInPrep.js`). |
| HR assistant | Answers questions over manager-visible team data; counts and completion facts are computed in code and provided as trusted context. Falls back to the computed completion facts. |

AI output is validated before display. It is advisory and does not replace manager judgment.

### Important source files

| File | Responsibility |
|---|---|
| `src/App.jsx` | Auth session and role-based dashboard routing. |
| `src/components/Login.jsx` | Sign-in and password recovery UI. |
| `src/lib/store.js` | Supabase Auth, profile, employee and review operations. |
| `src/components/ManagerDashboard.jsx` | Manager team dashboard and employee review flow. |
| `src/components/ReviewForm.jsx` | Scores, feedback, AI coach and review submission. |
| `src/components/EmployeeDashboard.jsx` | Employee's own review history and trend view. |
| `src/lib/ai.js` | AI prompts, provider requests and client-side fallbacks. |
| `src/lib/aiValidation.js` | Checks AI JSON responses before they're displayed. |
| `src/lib/reviewMetrics.js` | Review validation, team aggregates and the rule-based trend. |
| `src/lib/followThrough.js` | Finds a review's next step and checks whether the next review followed it up. |
| `src/lib/calibration.js` | Calibration statistics and rule-based findings. |
| `src/components/CalibrationReport.jsx` | The manager's Calibration tab. |
| `src/components/CheckInPrep.jsx`, `src/lib/checkInPrep.js` | The employee's check-in prep card and its rule-based fallback. |
| `tests/` | Unit tests run by `npm test` and by the deploy workflow. |
| `supabase/schema.sql` | Database schema, seed roster and RLS policies. |
| `supabase/functions/ai/index.ts` | Authenticated AI proxy and provider chain. |
| `.github/workflows/deploy.yml` | Automated tests, build and GitHub Pages deployment. |

## Local development and deployment

Requirements: Node.js/npm and, for Edge Function deployment, the Supabase CLI.

```sh
npm install
npm run dev
```

Vite reads `.env.local` for local development. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the intended Supabase project; copying `.env.production` to `.env.local` points local development at the live project, so reviews saved locally appear on the hosted site too. The repository's `.env.production` is used for production builds; its publishable key is public, but must never contain a service-role key or AI provider secret.

Run checks before deployment:

```sh
npm test
npm run build
```

GitHub Actions runs tests and builds/deploys the static app to GitHub Pages when changes are pushed to configured deployment branches. Database SQL and Edge Function changes require separate deployment to Supabase.

## Troubleshooting

| Symptom | Check |
|---|---|
| Invalid credentials or sign-in fails | Confirm the email/password and email confirmation status in Supabase Auth. Inspect the `auth/v1/token` response status and error; never share passwords or access tokens. |
| Sign-in succeeds but the app says the role/team is invalid | Confirm a matching `profiles.user_id` exists for the Auth user, with a valid role and `team_id`; employee profiles also need the correct `employee_id`. |
| Dashboard shows a data permission error | Confirm `schema.sql` and RLS policies are applied, the profile team matches the roster, and the request uses the expected signed-in account. Inspect the failed `rest/v1` request status and sanitized error. |
| Password reset email never arrives | Supabase's built-in email only delivers to your Supabase team's addresses, at a low hourly limit. Configure custom SMTP, or reset the password from **Authentication → Users**. |
| Password reset link does not return to the app | Check Supabase Auth **URL Configuration** for the deployed site URL and allowed redirect URLs. |
| AI features show fallback output or errors | Confirm the `ai` function is deployed, provider secrets are configured, and the signed-in request is accepted. Check function logs and provider rate limits. |
| Changes do not appear on the hosted site | Check the GitHub Actions deployment run, branch configuration, and browser cache. Supabase schema/function changes are deployed separately from the website. |

Never share passwords, session tokens, service-role keys, or provider API keys when asking for help. When reporting network errors, share only the status and sanitized error message.
