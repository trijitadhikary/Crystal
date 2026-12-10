# Crystal People (Lite) — Submission Note

## Hosted tool link
- https://trijitadhikary.github.io/Crystal/

## GitHub link
- https://github.com/trijitadhikary/Crystal

## Project summary
Crystal People (Lite) is a small internal prototype for monthly performance check-ins (team of ~20). Managers score employees 1–5 on **Output Quality, Attendance, Teamwork**, add a written comment per review, and submit one review per employee per month (stored in Supabase). Employees sign in and view their own **score history, timeline of feedback, and an AI-generated trend summary**. The app is built as a React (Vite) SPA with Supabase (Auth, Postgres + RLS, Edge Function for AI) and uses a **free AI API** via a server-side proxy.

## Tech stack
- **Frontend:** React 18 + Vite
- **Backend/services:** Supabase (Auth, Postgres, Row Level Security, Edge Functions)
- **AI:** Free AI providers routed through a Supabase Edge Function (`ai`) with fallbacks (Groq → Gemini if configured → Pollinations). The browser never calls providers directly; requests require a signed-in user token.

## What’s built (mapped to the assignment)
### Roles
- **Manager:** Team dashboard (completion, averages, declining signals, overrides visibility), roster search/filters, per-employee review form (1–5 × 3 + comment, 10–5000 chars), edit/update for the selected month (upsert by employee+period), HR assistant (team Q&A grounded in computed facts), and optional sample history load for demos.
- **Employee:** Own dashboard with latest/average stats, score chart, AI trend summary, and chronological timeline including comments and manager context (RLS-restricted to self).

### Persistence (Supabase)
- Tables include `teams`, `employees`, `profiles`, `reviews` (one row per employee per month: `period` `YYYY-MM`, three scores, generated `overall`, `comment`, `manager_id/name`, `team_id`, `ai_check`, timestamps). Constraints and RLS enforce role/team scoping.

### Login note (important deviation from “hardcoded users, no auth system”)
- The assignment stated: “Simple login — Hardcoded users are fine, no auth system needed.”
- This submission uses **Supabase Auth (email/password)** plus `profiles` (role/team/employee linkage) and RLS, because it enforces access rules server-side and better reflects a real internal tool.
- For easy evaluation, the sign-in UI may offer **demo accounts** (documented in README) so reviewers can switch roles quickly without manual provisioning steps during a demo.

## Why I used AI the way I did (and why it’s meaningful)
I treated AI as an assistant embedded in real workflows (not decoration):

1. **Feedback coach (manager, before/around submit):** Checks alignment between scores and comment (per-dimension mismatches, extreme scores without evidence, specificity issues), suggests a rewrite that preserves facts and uses `[placeholder: …]` for missing details (with heuristics fallback). This reduces vague or contradictory feedback and makes reviews more actionable.
2. **Refine feedback (optional):** Polishes manager wording for clarity/tone without inventing facts; if AI fails, the original draft is kept (explicit error) so data integrity is preserved.
3. **Trend summary + suggested actions (employee automatic / manager on demand):** Turns recent reviews into a short headline, trend label, strengths/focus, and 2–3 concrete actions grounded in comments (cached until data changes; heuristic fallback). This saves time vs. scanning raw history.
4. **HR assistant (manager):** Answers plain-English questions (e.g. who not reviewed this month) using **code-computed facts** plus RLS-scoped review context, with strict prompting to avoid speculation/invented numbers and plain-text safe rendering. This makes reporting questions faster without trusting the model for arithmetic.

Design choices: all AI calls go through a **single authenticated Edge Function** (no client-held provider keys), outputs are **validated/parsed defensively**, and every feature has a **non-AI fallback** or safe failure mode where appropriate.

## What I would improve with more time
- Add a clear in-app/onboarding copy for demo vs production data handling and make this submission note easy to find (e.g. link from README).
- Strengthen automated tests around AI validation paths and key UI flows (integration/e2e for manager submit + coach/refine).
- Improve accessibility (keyboard flows, ARIA polish) and mobile layout QA.
- Add export/share (e.g. PDF/CSV for a review period) and richer admin tooling for provisioning users/teams (while keeping RLS).
- Tune prompt/versioning and observability (structured logs/metrics for AI fallbacks, latency) and document provider/data-processing assumptions for reviewers.
- Optional: support multiple teams more explicitly in UI (schema already allows growth) and add audit history for overridden AI flags.

## How to run locally (brief)
- `npm install`, set env (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`; see `.env.example` / project docs), `npm run dev`.
- Tests: `npm test`, build: `npm run build`.
- Supabase schema and Edge Function deployment steps are documented in `README.md` and `docs/TECHNICAL_DOCS_AND_USER_GUIDE.md`.
