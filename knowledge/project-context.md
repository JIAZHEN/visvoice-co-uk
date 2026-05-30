# PronView Project Context

Last updated: 2026-05-24

## Product Goal

PronView is a pronunciation practice MVP with a Vite frontend and a lightweight Node backend. The backend is intended to protect the core pronunciation comparison logic, store user data, manage sentence content, support membership checks, and prepare the app for stronger AI accent analysis later.

## Current Stack

- Frontend: Vite, React, CSS
- Backend: Node.js, Express
- Local environment: Devbox/Nix with `nodejs@22` and `git@latest`
- Auth: JWT plus bcrypt password hashing
- Uploads: Multer memory upload for recorded audio
- Database: MongoDB through Mongoose when `MONGODB_URI` is configured
- Local fallback: in-memory users, sentences, and history when MongoDB is not configured
- Payment: Stripe checkout wiring when Stripe env vars are configured

## Main Files

- `package.json`: scripts and dependencies
- `vite.config.js`: Vite config and `/api` proxy to `http://localhost:8080`
- `src/main.jsx`: frontend app, auth UI, recorder, waveform, analysis, history, billing, admin UI
- `src/styles.css`: responsive app styling
- `server/index.js`: Express API, auth, sentence library, audio analysis, history, Stripe, admin routes
- `.env.example`: required environment variables for production-like setup

## Run Commands

Preferred reproducible shell:

```bash
devbox shell
```

Devbox scripts:

```bash
devbox run install
devbox run dev
devbox run test
devbox run build
```

Direnv is configured through `.envrc`; run `direnv allow` once if using automatic shell activation.

```bash
npm install
npm run dev
```

Frontend runs at:

```text
http://localhost:5173
```

Backend runs at:

```text
http://localhost:8080
```

Production build:

```bash
npm run build
```

Test suite:

```bash
npm test
```

## Implemented Frontend Features

- Homepage: professional promotional landing hero using `public/images/pronview-hero.jpg`, product value cards, and nav anchors into the practice studio
- Visual direction: distinctive pronunciation-studio UI with a bold voice stage, high-contrast signal report, grid-textured background, and expressive waveform treatment
- Practice ladder: users can practise `phonics -> letters -> words -> sentences` from the same Voice Stage flow
- Login and register UI visible near the top of the page for guests
- Logged-in header state with user name, plan, and logout
- Sentence category buttons: daily, business, interview, IELTS
- Practice mode buttons: phonics, letters, words, sentences
- Sentence selection
- Browser TTS playback with `SpeechSynthesisUtterance`
- Microphone recording through `MediaRecorder`
- Real-time waveform preview using Web Audio
- Recorded audio playback
- Upload recording to backend for analysis
- Server analysis panel with score, metrics, and feedback
- Learning history panel
- Stripe upgrade button
- Admin sentence creation form for admin users
- Responsive desktop/mobile layout

## Implemented Backend Features

- `GET /api/health`: service and storage status
- `POST /api/auth/register`: register account and return JWT
- `POST /api/auth/login`: login and return JWT
- `GET /api/sentences`: list sentence library
- `POST /api/analyze`: authenticated audio upload and server-side analysis
- Optional OpenAI transcription on `/api/analyze` when `OPENAI_API_KEY` is configured; defaults to `gpt-4o-mini-transcribe`
- Word-level alignment feedback: missing words, different words, extra words, word accuracy, pause coaching, and next-practice words
- Rule-based phoneme-level feedback for missing/misread words using `server/services/phonemeDictionary.js` and `server/services/phonemeDiagnosis.js`
- Seeded practice items now include phonics, letter-name targets, words, and sentence targets. MongoDB startup upserts seeds by stable `id`.
- `GET /api/history`: authenticated user history
- `POST /api/billing/checkout`: Stripe checkout or demo response if Stripe is not configured
- `POST /api/admin/sentences`: admin-only sentence creation

## Auth Behavior

- JWT is stored in `localStorage` as `pronview-token`
- User profile is stored in `localStorage` as `pronview-user`
- Protected routes expect `Authorization: Bearer <token>`
- The first registered user becomes admin
- `ADMIN_EMAIL` can also make a registered user admin

## Audio Analysis Status

The current analysis is still not full acoustic phoneme recognition, but it now combines three layers:

- acoustic heuristics from uploaded audio
- word-level correction from transcript-vs-target alignment
- rule-based phoneme coaching for missing/misread words

The acoustic layer extracts:

- energy
- pitch-like variation
- pause estimate
- duration estimate
- waveform buckets
- stress peak positions

Then it compares those features with each sentence template and reports:

- overall score
- wave similarity
- tone match
- word stress
- liaison
- intonation
- pause control
- feedback issues such as wrong word stress, missing liaison, flat intonation, and too many pauses

The word-level layer can detect:

- missing words
- different/misread words
- extra words
- word accuracy
- pause coaching
- next-practice words

The phoneme layer can return:

- expected IPA-like phoneme symbols per word
- stress hints such as `STAY-shun`
- sound-level tips for priority sounds like `/ð/`, `/ʃ/`, `/eɪ/`, `/iː/`, `/ɜː/`
- inferred confusions for misread words when the expected and heard word phonemes differ

When `OPENAI_API_KEY` is present, the backend calls OpenAI Speech-to-Text at `/v1/audio/transcriptions`; when absent, word-level correction is unavailable unless tests or development calls pass `transcriptText`.

This keeps the core logic off the frontend. The next major upgrade for production-grade accent correction is true acoustic phoneme recognition or forced alignment with timestamps inside each word.

Audio and wave comparison tests live in:

- `test/audio-analysis.test.js`: unit tests for feature extraction, waveform buckets, stress scoring, and pronunciation comparison
- `test/analyze-api.test.js`: integration tests for auth-gated audio upload, backend analysis, and history persistence
- `test/word-alignment.test.js`: unit tests for transcript-vs-target alignment and correction feedback
- `test/phoneme-diagnosis.test.js`: unit tests for phoneme dictionary fallback and rule-based phoneme coaching

## Storage Behavior

If `MONGODB_URI` is set and MongoDB is reachable:

- users, sentences, and history are stored in MongoDB
- seed sentences are inserted if the sentence collection is empty

If MongoDB is not reachable:

- the backend logs a warning
- data is stored in memory
- data resets when the server restarts

## Stripe Behavior

Required env vars:

```text
STRIPE_SECRET_KEY
STRIPE_PRICE_ID
CLIENT_URL
```

If Stripe is not configured, `/api/billing/checkout` returns a demo message instead of failing.

## Important Product Notes

- The phrase "100% anti-copy" should be treated as a business aspiration, not a literal security guarantee.
- Moving algorithms server-side prevents casual frontend copying, but production protection still needs rate limits, abuse monitoring, secure deployment, payment webhooks, and careful API design.
- Browser TTS is useful for MVP, but production standard voice templates should use curated audio and stored waveform templates.
- Current waveform templates are seeded static objects in `server/index.js`.

## Screenshots

Generated screenshots are currently stored at:

- `pronview-desktop.png`
- `pronview-mobile.png`

They are useful for quick visual context but are generated artifacts, not source files.

## Likely Next Steps

- Add a real `.env` for MongoDB and Stripe
- Add Stripe webhook handling to update user plan from payment events
- Add route-level membership gates for premium-only analysis/history limits
- Persist uploaded audio files or extracted waveform data based on privacy requirements
- Move sentence seed data out of `server/index.js` into a seed script or admin import
- Add rate limiting and stronger input validation
- Add automated tests for auth, analysis, admin permissions, and billing behavior
- Replace heuristic analysis with a real audio/phoneme pipeline in Phase 2
