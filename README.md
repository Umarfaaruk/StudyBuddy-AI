<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo-dark.svg">
  <img src="public/brand/logo-light.svg" alt="StudyBudieai" width="520">
</picture>

**Crack JEE, NEET & GATE with an AI tutor that knows your weak spots.**

Diagnostic-led practice, syllabus-grounded answers, and a study plan built around your exam date.

[**Try it live →**](https://study-buddy-ai-nu-seven.vercel.app) &nbsp;·&nbsp;
[Take the free diagnostic](https://study-buddy-ai-nu-seven.vercel.app/free-test) &nbsp;·&nbsp;
[Pricing](https://study-buddy-ai-nu-seven.vercel.app/pricing)

![React](https://img.shields.io/badge/React_18-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white)
![Groq](https://img.shields.io/badge/AI-Groq_Llama_3.3-F55036)

<img src="docs/screenshots/landing-hero.png" alt="StudyBuddy AI landing page" width="900" />

</div>

---

## Why StudyBuddy AI

Most students preparing for competitive exams don't fail for lack of content. They fail because they
spend hours on chapters they already know and avoid the ones that cost them marks. StudyBuddy AI finds
those weak chapters first, then builds every day of practice around fixing them, paced to your exam date.

- 🎯 **Diagnostic first.** A 20-question adaptive test ranks your weakest chapters before you study anything.
- 📅 **A plan that fits your date.** Day-by-day study blocks generated from your diagnostic and exam date.
- 🤖 **An AI tutor grounded in the syllabus.** Answers cite the chapter and exam they come from.
- 📈 **Proof you're improving.** Readiness score, subject mastery and mock-test score trends.
- 📚 **Study-only by design.** Songs, movies, games and other distractions are blocked everywhere in the app.

## Screenshots

| Exam Prep hub | Pricing |
|---|---|
| <img src="docs/screenshots/exam-prep-hub.png" alt="Exam Prep hub with readiness score, prep path and subject mastery" /> | <img src="docs/screenshots/pricing.png" alt="Free, Pro Monthly and Pro Yearly plans" /> |

## Features

### Exam preparation (JEE Main, NEET, GATE CS / ECE)

| Feature | What it does |
|---|---|
| **Exam Prep hub** | One path from diagnostic to mocks: readiness score, subject mastery, "fix these first" chapters and today's plan |
| **Adaptive diagnostic** | 20 questions that adapt to your answers and rank your weakest chapters |
| **Personal study plan** | Generated from the diagnostic and paced to your exam date |
| **Spaced revision** | SM-2 review queue that brings chapters back before you forget them |
| **Mock tests** | Timed, exam-condition papers with a refresh-proof clock, percentile and score trend |
| **Free public test** | Try a diagnostic at `/free-test` without signing up |

### AI learning tools

- **AI Tutor**: chat about any topic or your own uploaded study materials
- **Ask Doubt**: AI doubt solving with image and camera support, plus doubt history
- **YouTube summarizer**: watch lessons inside the app with transcripts, notes and AI summaries side by side
- **AI flashcards & study planner**: turn materials into flashcards and roadmaps
- **Practice Arena**: topic-based quizzes and chapter drills
- **Digital Library**: search eBooks, including a curated list of standard GATE books
- **Quick tools & Deep Focus mode**: notes, calculator, study timer and a distraction-free UI

### Motivation and community

- **XP, streaks and achievements** for every study session
- **Leaderboards**, "most improved" rankings and friends
- **Weekly email digest** of progress

### Safety and quality

- **Study-only guard**: entertainment requests are refused with a clear warning in the AI, YouTube, uploads and library search
- **Bad-word filter** across languages (English, Telugu, Hindi and more, in script and romanized)
- **Feedback & issue reports** with admin replies delivered to the student's notifications

### Admin panel

Users, feedback, complaints, question bank, cohorts and insights, all behind a separate admin login.

### Plans

| | Free | Pro |
|---|---|---|
| AI Tutor & Ask Doubt | 20 requests / day | Unlimited |
| Mock tests | 1 / month | Unlimited |
| Diagnostic, practice, lessons, streaks | ✅ | ✅ |
| Price | ₹0 forever | ₹99 / 30 days or ₹799 / year |

> Online payments (Razorpay) are **coming soon**. Until then every student uses the app on the free plan.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, Framer Motion, GSAP, Recharts, KaTeX |
| Backend | Supabase (Auth, Postgres with RLS, Storage, Realtime) |
| Server functions | Vercel serverless functions (`/api`) for AI proxy, grading, payments and emails |
| AI | Groq (Llama 3.3 70B) through a server-side proxy, so API keys never reach the browser |
| Integrations | YouTube Data API, Supadata transcripts, Open Library, Resend email, Razorpay, Sentry |
| Hosting | Vercel |

## Architecture

```
Browser (React SPA)
   │  Supabase JS (anon key, protected by Row Level Security)
   ├────────────────────────────────► Supabase: Auth · Postgres · Storage
   │
   │  /api/* (user's JWT)
   └────────────────────────────────► Vercel functions
                                          ├─ groq.ts        → Groq LLM (study-only guard, daily quota)
                                          ├─ grade.ts       → diagnostic & mock grading, mastery
                                          ├─ youtube-transcript.ts → YouTube + Supadata
                                          ├─ ndli.js        → library search
                                          ├─ payments.ts    → Razorpay orders & webhook
                                          └─ send-weekly-emails.ts → Resend (cron)
```

## Getting started

**Requirements:** Node.js 20+ and npm, a Supabase project and a Groq API key.

```bash
git clone https://github.com/Umarfaaruk/StudyBuddy-AI.git
cd StudyBuddy-AI
npm install

cp .env.example .env.local   # fill in your Supabase and Groq keys
npm run dev                  # http://localhost:5000
```

Apply the SQL files in [`supabase/migrations`](./supabase/migrations) to your Supabase project in order.
[`SETUP.md`](./SETUP.md) explains every third-party service, where to get each key and where it goes.
Run `npm run verify` to check what is configured and reachable.

### Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build (with SEO pages and source maps stripped) |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (diagnostic, readiness, XP, study guard, profanity, payments…) |
| `npm run verify` | Check environment variables and external services |

## Environment variables

See [`.env.example`](./.env.example) for the full list. `VITE_*` variables are shipped to the browser, so
only publishable values may use that prefix. Everything else stays on the server.

| Variable | Scope | Description |
|---|---|---|
| `VITE_SUPABASE_URL` | client | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | client | Supabase anon key (safe in browser; RLS protects data) |
| `VITE_SENTRY_DSN` | client | Sentry DSN for error monitoring (optional) |
| `VITE_SENTRY_TRACES_SAMPLE_RATE` | client | Sentry trace sample rate (optional) |
| `GROQ_API_KEY` | server | Groq API key for the `/api/groq` proxy |
| `SUPABASE_URL` | server | Supabase project URL (server functions) |
| `SUPABASE_SERVICE_ROLE_KEY` | server | Supabase service-role key, bypasses RLS, server-only |
| `YOUTUBE_API_KEY` | server | YouTube Data API key (video metadata) |
| `SUPADATA_API_KEY` | server | Supadata key (YouTube transcripts) |
| `RESEND_API_KEY` | server | Resend API key (weekly email digest) |
| `RESEND_FROM` | server | Verified "from" address for Resend emails |
| `CRON_SECRET` | server | Secret guarding the weekly-email cron endpoint |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | server | Razorpay payments (optional until payments launch) |

## Project structure

```
api/                  Vercel serverless functions (AI proxy, grading, payments, emails)
src/
├── components/       Shared UI, layout and landing components
├── contexts/         React contexts (auth)
├── hooks/            Custom hooks
├── lib/              Services: AI, Supabase, analytics, profanity filter, utils
└── pages/
    ├── admin/        Admin panel and insights
    ├── diagnostic/   Adaptive diagnostic and results
    ├── doubts/       Ask Doubt, AI solution, camera Q&A
    ├── lessons/      Lessons and lesson viewer (YouTube + tools)
    ├── materials/    AI Tutor, flashcards, study planner, uploads
    ├── mock/         Mock tests and results
    ├── progress/     Progress dashboard
    ├── quiz/         Practice Arena
    └── social/       Leaderboard, friends, achievements
supabase/migrations/  Database schema, RLS policies and seed data
tests/                Unit, QA, load and end-to-end tests
```

## Roadmap

- [x] JEE Main, NEET and GATE (CS / ECE) syllabus, questions and mock tests
- [x] Adaptive diagnostic, study plan and spaced revision
- [x] Study-only guard and multilingual bad-word filter
- [x] Free and Pro plans
- [ ] Online payments with Razorpay
- [ ] Custom domain
- [ ] More exams and mock papers

## Contact

Built by [@Umarfaaruk](https://github.com/Umarfaaruk), developer and UI designer.
Found a bug or have an idea? Use **Feedback** inside the app or open an issue.

## License

This project was built as part of a freelancing engagement for a company called
**StudyBuddy AI**. StudyBuddy AI holds all rights to this product and its associated
deliverables. My role was specifically that of the **developer and UI designer**.

This repository and its contents are proprietary to StudyBuddy AI and are not licensed
for reuse, redistribution, or modification without their explicit permission.

© 2026 StudyBuddy AI. All rights reserved.
