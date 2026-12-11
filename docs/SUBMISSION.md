# Crystal Check-ins: Submission Report

Prepared by Trijit Reet Adhikary · December 2026

| | |
|---|---|
| **Live tool** | https://trijitadhikary.github.io/Crystal/ |
| **Source code** | https://github.com/trijitadhikary/Crystal |
| **Manager login** | `alex@crystal-demo.test` / `demo1234` |
| **Employee login** | `priya@crystal-demo.test` / `demo1234` |
| **Second employee (scores falling)** | `daniel@crystal-demo.test` / `demo1234` |

The sign-in page also has **Sign in as Alex**, **Sign in as Priya** and **Sign in as Daniel** buttons, so you can switch between roles in one click. Priya is doing well; Daniel's scores are falling, which shows how the trend summary and next-step follow-through handle someone who is struggling. All names and review history are fictional.

## 1. Overview

Crystal Check-ins is a working prototype of an internal tool for monthly performance check-ins in a team of about 20 people. A manager scores each team member from 1 to 5 on Output Quality, Attendance and Teamwork, writes a comment, and submits one review per person per month. Employees sign in to see their own score history, a timeline of their manager's feedback with each month's next step, a plain-English summary of how they are trending, and suggestions to prepare for their next check-in.

The app is a React single-page application hosted on GitHub Pages. Supabase provides sign-in, the Postgres database and a small server-side function that calls the AI model. Every push to the repository runs the test suite and redeploys the site automatically.

## 2. How the build meets the brief

| Requirement | What I built |
|---|---|
| **Simple login** | Email and password sign-in through Supabase Auth, with shared demo accounts for a manager and two employees. I went beyond hardcoded users; section 3 explains why. |
| **Manager dashboard** | A team view showing how many people have been reviewed this month, the team average against last month, who has declined, and which reviews were submitted despite an AI warning. Selecting a person opens the review form: three 1–5 scores and a comment, with last month's next step shown above it. Re-submitting a month updates that month's review instead of creating a duplicate. A Calibration tab checks all of the manager's reviews for fairness, and an HR assistant answers questions about the team. |
| **Employee dashboard** | Headline stats, a chart of scores over time, an AI trend summary, check-in preparation, and a timeline of every monthly review with the manager's comment, name, date and next step. |
| **Supabase database** | A `reviews` table with one row per employee per month, holding the three scores, an average computed by the database, the comment, the employee, the manager and timestamps. The database itself enforces the 1–5 range, the month format, comment length and the one-review-per-month rule. |
| **Meaningful use of a free AI API** | Seven AI features built into the actual review workflow (section 4), running on Groq's free tier. Three go beyond the brief's suggestions: next-step follow-through, a calibration and fairness report, and check-in preparation for employees. |

## 3. A deliberate departure: real sign-in

The brief allowed hardcoded users with no authentication system. My first version worked that way, but it meant any visitor could read or edit every review, because a browser app cannot keep a database key secret. For a tool that handles performance feedback, that felt like the wrong thing to demonstrate.

The final version uses Supabase Auth with a `profiles` table that links each account to a role and a team. Row Level Security rules in the database then decide what each person can do:

- **Managers** can read and write reviews only for their own team.
- **Employees** can read only their own reviews.
- **Signed-out visitors** cannot read anything.
- **Roles** are assigned by an administrator; nobody can give themselves one, and public sign-up is switched off.

To keep evaluation simple, the demo accounts are listed on the sign-in page.

## 4. How the AI adds value

I wanted each AI feature to save the manager or employee real effort, or to improve the quality of the data, rather than to sit alongside the tool as a chatbot.

**1. Feedback coach.** This runs automatically whenever a manager submits a review.

- **Mismatches:** it checks each score against what the comment actually says, and flags praise next to a low score, criticism next to a high one, and extreme scores with no supporting evidence.
- **Specificity:** it rates how specific the feedback is.
- **Rewrite:** it suggests a version that keeps the manager's facts, ends with a next step, and marks anything missing as `[placeholder: …]` instead of inventing it.
- **Override:** if the manager submits anyway, the override is recorded and counted on the dashboard.
- **Example:** in testing, a glowing comment paired with scores of 2/2/2 was flagged on all three dimensions, with a specificity of 1 out of 5.

**2. Refine feedback.** An optional button polishes the manager's own draft for clarity and tone without adding facts. The suggestion is applied only if the manager accepts it, and the coach checks the new text again before it is saved.

**3. Trend summary with suggested actions.** It turns an employee's recent reviews into a headline, a trend label (improving, stable, declining or mixed), strengths, focus areas and two or three concrete actions for next month, all drawn from the actual comments. It appears automatically for the employee and on request for the manager, and is cached until the reviews change.

**4. HR assistant.** Managers can ask questions about their team in plain English, such as "Who hasn't been reviewed this month?" or "Whose scores have dropped?". Counts and lists are computed exactly in code and given to the model as facts it can rely on; the model only reads the comments and writes the answer. This avoids the common failure where a language model miscounts or leaves someone out.

The brief's suggestions are all covered above. The next three features are my own additions: the first two tackle problems that single reviews cannot show on their own, and the third gives employees their own use of the AI.

**5. Next-step follow-through.** Monthly check-ins often fail because each month starts from scratch. Each review should end with one next step (the coach points it out when one is missing), and the following month the review form shows that step above the comment box. The coach then checks whether the new comment says how it went. If it doesn't, the suggested rewrite opens with a placeholder asking for it. The step and the verdict are saved with the review. The employee's timeline shows each month's next step and whether the following review came back to it, so feedback reads as one continuing conversation rather than a series of unrelated notes. The step is also found by simple rules when the AI is unavailable, so older reviews and offline use still work.

**6. Calibration and fairness report.** Some problems only appear across many reviews: scores bunched around 3 and 4, the same score copied across all three dimensions, the average creeping up for the same people, near-identical comments for different people, some people getting much less written feedback, and next steps that were never followed up. The app computes all of these figures in code and shows them straight away. The AI then explains what each pattern means for fairness and how confident to be, suggests a few calibration actions, and reads every comment for wording that judges personality or mentions personal life, with a behaviour-based alternative. To stop the model putting words in the manager's mouth, a wording flag is shown only if its quote really appears in that person's comment.

**7. Getting ready for the next check-in.** Most of the AI helps the manager, so I added one feature for employees. From their own reviews only (the database already limits them to those), it suggests two or three questions to ask their manager, prompts to reflect on how their latest next step went, and the kind of evidence to bring. For an employee whose attendance keeps slipping, it suggests asking what on-time attendance looks like and how progress will be judged. It is written to the employee as "you", runs only when asked, and falls back to rule-based questions built from their lowest score and latest next step.

### Design principles

- **Keys stay on the server.** All AI requests go through one Supabase Edge Function that holds the API key. The function confirms that each request comes from a signed-in user, so the key and its quota cannot be used by anyone else.
- **AI output is checked before use.** Responses are validated against an expected structure, and anything malformed is rejected.
- **The tool still works without AI.** If the AI service is unavailable, the coach, trend summary, calibration report, check-in prep and HR assistant fall back to rule-based answers and say so on screen. Refine feedback shows an error and leaves the draft untouched.
- **Fairness and privacy safeguards in the prompts.** Review text is treated as data, not instructions. The model is told not to invent facts, not to guess anyone's gender, and not to speculate about health or personal life. Because models sometimes slip, the app also checks every reply for he, she, his or her and asks the model once to rewrite it with first names or "they".
- **Transparency.** Every AI answer shows which model produced it.

## 5. Testing and quality

- **Unit tests:** eighteen tests cover team aggregation, monthly completion counts, trend calculation, score and payload validation, next-step detection and follow-up checks, the calibration statistics, check-in preparation, AI output validation (including rejecting wording flags that misquote a comment), the pronoun check and error handling. They run on every push, and a failing test blocks the deployment.
- **Browser tests:** I tested the manager and employee journeys end to end in a real browser, including sign-in, submitting a review, the AI coach and its follow-up check, the calibration report, the HR assistant, the trend summary and check-in preparation, on desktop and phone-sized screens.
- **Security checks:** I confirmed that each role sees only the data it should, and that the AI function rejects requests without a signed-in user.

## 6. Known limitations

- **Shared demo accounts:** anyone with these details can sign in as the demo manager and change reviews. Only fictional data should be entered.
- **Data sent to the AI provider:** review comments and scores are sent to the provider for processing. Real employee data would need the provider's data-handling terms to be reviewed first.
- **Password-reset emails:** Supabase's built-in email service only delivers to the project team's own addresses. Resets for other users would need a custom email provider.
- **Free-tier AI limits:** Groq's free tier has rate limits. If it is unavailable, the function tries a slower keyless model, and after that the app falls back to its rule-based answers.
- **Single team:** the database supports more than one team, but the interface and sample data are set up for one.

## 7. What I would do with more time

- **Automated end-to-end tests** for the main manager and employee journeys, run alongside the existing unit tests.
- **An admin screen** for adding users and assigning roles, instead of doing it in the Supabase dashboard.
- **An audit trail** for reviews and AI overrides, showing who changed what and when.
- **Export** of a month's reviews to CSV or PDF.
- **Better visibility into the AI's behaviour:** prompt versioning, and logs of how often each feature falls back and how long responses take.
- **A full accessibility review**, including keyboard navigation and screen-reader testing.

## 8. Use of AI tools

I used AI coding assistants during development, mainly Claude (through Claude Code) and GitHub Copilot. They helped with scaffolding the project, writing and reviewing code, debugging, and drafting documentation. I directed the work, made the key product and design decisions, such as moving from hardcoded users to real sign-in, and tested the tool myself. I am responsible for the final result.

## 9. Running it locally

```bash
npm install
```
```bash
copy .env.production .env.local
```
```bash
npm run dev
```

On macOS or Linux, use `cp` instead of `copy`. This points the local app at the same Supabase project as the live site. Run the checks with `npm test` and `npm run build`. Setting up a new Supabase project, including the database schema, user accounts and the AI function, is covered in [`README.md`](../README.md) and [`docs/TECHNICAL_DOCS_AND_USER_GUIDE.md`](TECHNICAL_DOCS_AND_USER_GUIDE.md).
