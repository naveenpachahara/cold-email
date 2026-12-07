# Cold Mail: cold-emailing tool for India startups
Node.js + Express + MongoDB, plain HTML/CSS/JS front end. No API keys. See METHODOLOGY.md for the full write-up.

Flow: Background (resume) -> ranked People with profiles -> Email draft + test send to yourself -> Tracker.

## Setup (no database install needed)
1. Install Node 18+.
2. `npm install`
3. `cp .env.example .env` (optional; only needed for test email or Atlas).
4. `npm start`, then open http://localhost:3000.

Storage: MongoDB if `MONGODB_URI` is set (Atlas free tier works) or one runs on 127.0.0.1:27017; otherwise a local JSON file in `.localdata/`. The badge at the top of the page shows which one is in use. Data seeds from `data/*.csv` and reloads when the founder list changes; `npm run reseed` forces it.

Optional test send: set `SMTP_USER` and `SMTP_PASS` (Gmail app password) in `.env`. Emails always go to yourself, never to founders. Without them, "Send" saves the email as a draft in the tracker.

## Other commands
- `npm test` runs the matching/email logic checks.
- `npm run verify` guesses founder emails from name + domain and checks MX (fill `domain` in `data/startups.csv` first).

## Data
`data/startups.csv`, `data/founders.csv` hold real, public-source rows with a `source_url` each. Blank means not found. Keep college/company names consistent; `;` separates multiple values.
