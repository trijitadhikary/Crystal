# Crystal Check-ins: Architecture

## Request flow

```
React app ── Supabase Auth ── profiles ── role/team identity
    │
    ├── PostgREST ── employees and reviews (RLS-scoped)
    └── AI requests ── authenticated Edge Function ── Groq/Gemini/Pollinations
```

The static site holds only the Supabase publishable key. Authentication, team membership and database authorization are enforced by Supabase; the client does not choose its own role or team.

## Main files

| File | Responsibility |
|---|---|
| `src/App.jsx` | Restores Supabase Auth sessions, loads the signed-in user's provisioned profile, and routes by role. |
| `src/components/Login.jsx` | Email/password sign-in; there are no demo accounts or public role selection. |
| `src/lib/store.js` | Auth helpers and Supabase queries for profiles, employees and reviews. |
| `src/lib/reviewMetrics.js` | Pure review validation, aggregation, overall scores and deterministic trends. |
| `src/lib/aiValidation.js` | Parses and validates structured AI coach and trend responses. |
| `src/lib/seed.js` | Creates fictional sample reviews for a manager's authorized team. |
| `src/lib/ai.js` | Prompts and provider calls for coaching, feedback refinement, trends and HR Q&A. |
| `src/components/ReviewForm.jsx` | Monthly review editing, AI coach/refinement controls and upsert workflow. |
| `src/components/ManagerDashboard.jsx` | Team roster, per-month completion, aggregates, review form and HR assistant. |
| `src/components/EmployeeDashboard.jsx` | Auth-scoped personal score history and feedback timeline. |
| `supabase/schema.sql` | Team/profile/review schema, migration from the demo policies and RLS. |
| `supabase/functions/ai/index.ts` | Provider proxy; deploy with JWT verification enabled. |
| `tests/` | Node built-in tests for aggregation/trends, AI output validation and error formatting. |

`supabase/ai_evaluation_schema.sql` remains a separate reference schema and is not used by the app.

## Authentication and authorization

1. Supabase Auth signs in the user by email and password; its session is persisted by `@supabase/supabase-js`.
2. `App.jsx` listens for auth-state changes and resolves the Auth user ID against `public.profiles`.
3. A manager profile has a `team_id`; an employee profile also maps to exactly one `employee_id`. Employee profile/team consistency is enforced in SQL.
4. Profile provisioning is administrative only. The client can select its own profile but cannot insert or update role/team assignments.
5. Postgres RLS lets managers read/write reviews and roster rows for their team. Employees can read only their own roster row and reviews. Anonymous access is revoked.

The current SQL seeds one fictional `engineering` team and its roster. Create/invite Auth users and provision `profiles` as shown in the repository README. Never enable self-registration with user-selected roles.

## Data model and review workflow

- `teams` owns roster rows in `employees`; `profiles` maps Auth users to roles, teams and (for employees) employee IDs.
- `reviews` stores one row per employee and month. Its unique `(employee_id, period)` key makes resubmission an upsert.
- Review inserts and updates require the authenticated manager's user ID, matching team membership and a roster employee from that same team.
- Completion is derived from distinct employee IDs with a review in the selected month; it is not a separate mutable flag that can drift from saved reviews.
- The schema migrates existing rows for seeded employee IDs to the seeded team. Rows with unknown employee IDs are left unscoped and are not exposed by RLS.

## AI workflow

- **Coach:** reviews scores and draft feedback for alignment and specificity. Its JSON response is validated; invalid or unavailable AI output falls back to deterministic rules.
- **Refine feedback:** a separate manager action sends the exact draft and scores to a prompt that forbids adding facts. The returned suggestion is displayed for review and only replaces the draft when the manager accepts it. The form then requires a fresh coach check before saving.
- **Trend summary:** validates structured trend output and falls back to computed score trends.
- **HR assistant:** receives only the manager's RLS-visible team records and the roster returned by RLS; exact review completion is calculated in code.

The Edge Function receives the signed-in access token. Keep Supabase JWT verification enabled. The provider API key is stored as a Supabase secret, not in the frontend. Review comments and scores are sent to the configured external AI provider; confirm its data-handling terms before using real employee information. If the function is unavailable, the client uses deterministic coach/trend/HR fallbacks and surfaces refinement errors rather than calling an AI provider directly.

## Tests

Run `npm test` for focused checks of month-scoped aggregation, completion counts, chronological trends, score/payload edge cases, AI JSON/output validation and error formatting. Run `npm run build` to validate the production React bundle.
