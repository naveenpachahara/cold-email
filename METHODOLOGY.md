# Methodology Doc: Cold-Emailing Tool for India Startups

Draft for the Proofr assignment. Items marked **[FILL]** must be replaced with your own real numbers or words before submitting.

## Approach

**The problem as I understood it.** A student or early-career person wants to work at a good Indian startup but cold-emails badly: they do not know who to write to, and generic emails get ignored. The brief asks for a tool that takes the user's background, ranks founders by what they have in common with the user, and drafts a short personal email to each one, which the user reviews and sends.

**What I built.** A Node.js and Express web app (HTML, CSS and vanilla JavaScript front end, MongoDB database) with four steps that follow the flow of the reference tool (Mapped): (1) add background by uploading a PDF or DOCX resume and confirming the extracted facts, (2) a ranked list of founders with a one-line reason for each and an expandable profile, (3) a draft email the user edits and test-sends to themselves, (4) an outreach tracker with statuses. Unlike Mapped, the pool is startup founders in India, not bankers.

**From a minimal brief to a product.** I walked through Mapped's public page to understand the flow, then cut it to what the brief asked for. The key product insight I took from it: each email is built around one strong shared hook (college, past company, interest), not a list of everything we share. I implemented that idea in my own code, my own scoring and my own email template. I left out login, calendar booking, payments and Gmail OAuth because the core of the assignment is matching and a believable email.

## Data sourcing

**How I sourced it.** I started from public Indian startup funding news (Inc42, Entrepreneur India, TechCrunch India) from November to early December 2026 to find recently funded companies, then read each company's coverage and public profiles to find founders, their colleges and past employers. Every row has a `source_url` so each fact can be checked.

**Rules I followed.** Only public pages; no scraping against any site's terms; no LinkedIn scraping (the LinkedIn column is for a manually added link only). If a fact, such as a founder's college, was not in a public source, I left it blank rather than guess. College and company names are normalised (always "IIT Kanpur") so matching works.

**How I chose startups I would want to work at.** Recently funded (Seed to Series B) so they have runway; founders with a visible technical or domain background; sectors I care about (AI, deeptech, spacetech, climate); a team small enough that a new joiner owns real work; and the company is still operating (at least one Indian AI startup shut down in late November 2026, so I checked).

**Current size.** **[FILL: final number]** startups and **[FILL]** founders. First verified batch: Bharat Semi (Seed, New Delhi), SatSure (Series B, Bengaluru), NeuralGarage (Series A, Bengaluru). **[FILL: add the rest and your own one-line reason for each]**

## Email-finding method

**Approach (all free).** (1) Get the company's domain from its website. (2) Generate common address patterns for each founder: `first@domain`, `first.last@domain`, `flast@domain`. (3) Check the domain can receive mail by looking up its MX record (`verify_emails.js`, using Node's built-in DNS). (4) Rank guesses: start-ups usually use `first@`, so that is the first guess and the others are kept as alternates.

**What this does and does not prove.** An MX check proves the domain accepts email. It does not prove the mailbox exists, so I mark the status `mx_ok_unverified`, never "valid". A stronger check (an SMTP probe plus catch-all detection) needs outbound port 25, which most home and cloud networks block, and probing can get an IP blocklisted. I therefore treat SMTP checking as a paid or dedicated-server step.

**Real-sample result.** **[FILL: run verify_emails.js on your founders and paste: X of Y domains have MX; Z founders have a guess.]**

**Cost per 1,000 founders.** Free route: compute is zero; the cost is my time, about **[FILL: hours]** per 100 founders to collect domains and names by hand. Paid route: cost = (lookups + verifications) x per-credit price from a provider such as Hunter or Apollo. **[FILL: check each provider's current public pricing and compute it for 1,000 founders; I did not use paid tools and did not want to quote prices from memory.]** Sensible plan: free pattern guess plus MX for everyone, then paid verification only for the top-ranked founders a user is about to email.

**Safety.** No emails were sent to real founders. The only send path goes to the user's own address.

## Matching and personalisation

**Matching is rules, not an LLM.** Each founder gets a score from weighted shared facts between the user's profile and the founder's: same college (30), shared past company (25), shared skills (20), shared interests (15), same city (10). Each match produces a human-readable reason ("Both studied at IIT Kanpur"), and the first reason becomes the "Connection" chip in the list.

**Why rules.** They are deterministic, free, explainable, and every reason is a fact that exists in the data. The weights are my starting judgment, not tuned on data. I put college and past company on top because a shared institution is the strongest reason a stranger replies.

**Keeping emails true and personal.** The email is built only from the matched facts, the founder's startup and sector, and one clear ask (a 15-minute call). The user always edits it before sending. Polishing wording with a local open-source model (for example through Ollama) is a planned addition, restricted so it cannot add facts; it is not in this version.

## Tools and AI used

- **Claude (Anthropic)** as my AI coding and research assistant: it helped plan the flow, write the Streamlit app and scripts, and find funding-news leads. I reviewed the code and checked founder facts against their sources.
- **Node.js, Express, MongoDB (Mongoose) and plain HTML/CSS/JS** for the app and storage.
- **pdf-parse and mammoth** to read PDF and DOCX resumes.
- **Nodemailer** for the test send to myself.
- **Node's built-in dns module** for MX checks.
- **Web research** on public news and company pages.

## Tech stack and architecture

Node.js and Express serve a JSON API and a static front end (`public/`: HTML, CSS, vanilla JS). MongoDB (or, if none is reachable, a local JSON file with the same interface) holds three collections: `founders` (with the startup details embedded), `profiles` and `outreach`. The CSVs in `data/` are the source of truth and are seeded into MongoDB on first start. Flow: the resume is parsed on the server (pdf-parse or mammoth), facts are extracted by matching against the vocabulary in the database, the user confirms them, `score()` in `lib/match.js` ranks founders, `draft()` builds the email, and `/api/send` sends a test through SMTP to the user's own address and records it in the tracker. I chose this stack because it is the one the role uses, it is free and needs no keys, and a full flow can be built and explained in a day.

## Costs

**To run now:** zero. Local run, or a free hosting tier with MongoDB Atlas's free cluster; no paid APIs. Sending uses the user's own Gmail with an app password kept in environment variables, never in the repository.

**At scale (estimate, **[FILL: verify]**):** hosting and a small database roughly tens of dollars a month; a hosted open-source model for drafts is the main variable cost; paid email lookup and verification would be the largest line, scaling with the number of founders enriched. The saving idea is to enrich only the founders a user shortlists.

## Limitations and trade-offs

- The database is small and hand-verified: quality over size. Many fields (colleges, skills, interests) are still blank.
- Resume parsing only recognises facts already present in my database, so a new company or college on a resume is missed. An LLM extractor would fix this.
- Email verification stops at MX; addresses are guesses, not confirmed.
- Matching weights are untuned, and the user's sector preference is not yet in the score.
- Emails come from a template, so they can feel samey; the resume is not attached.
- Cut on purpose: login, Gmail/Outlook OAuth, calendar booking, payments. Test sending only to myself.
- Not tested at scale or with many real resumes. **[FILL: anything else you tested]**

## Beyond the product

**Where I would take it.** (1) Put the user's goal and sector preference into the score, and show "why this startup" next to "why this founder". (2) Pull in hiring signals (open roles, recent funding) so outreach goes to teams that are growing. (3) Learn from outcomes: record which hooks get replies and re-weight the scoring. (4) Follow-up reminders and reply tracking through a mailbox connection. (5) Better drafts with a local model plus a strict fact-check step that rejects any sentence containing a fact not in the profile.

**Scaling.** Move CSVs to Postgres, enrich founders in a background queue, cache MX results, rate-limit sending per user, and keep a suppression list so nobody is emailed twice or after opting out.

**If I were the founder.** I would start with one narrow audience (final-year students targeting early-stage startups), win on reply rate rather than email volume, and treat trust as the product: transparent reasons, no spam, and respect for founders' inboxes.
