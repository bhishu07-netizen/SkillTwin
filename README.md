# SkillTwin

**Prove the skill. Then plan the path.**

Live: https://skilltwin-cosv.onrender.com (free plan: the first visit after a quiet spell can take about a minute)

SkillTwin measures what you can actually do, not what your CV claims, and then computes the shortest learning path to the role you want.

1. **You**: say what you know and how well (paste a CV or pick skills).
2. **Verify**: adaptive Python and SQL tests graded on the server, plus GitHub repos as evidence. Out comes a demonstrated level and a confidence score: `0.70 × test + 0.20 × evidence + 0.10 × consistency`.
3. **Match**: fit for every role from your *verified* levels, beside what your claims alone would give.
4. **Path**: a dependency-ordered roadmap, the best next moves by fit gained per hour, and an Ask box that explains the result.

Every score, fit and ordering is computed by deterministic Python. Gemini only rewords explanations, and any wording that changes a number is thrown away.

## Run it
```
cd backend
pip install -r requirements.txt
python app.py        # http://localhost:5000
```
Optional: put `GEMINI_API_KEY=...` in `backend/.env` for AI wording. Details in [HOW_TO_RUN.md](HOW_TO_RUN.md), design in [ARCHITECTURE.md](ARCHITECTURE.md).

## Stack
Flask + SQLite backend (`backend/`), a plain HTML/CSS/ES-module frontend with a Canvas 2D hero (`frontend/`), hosted on Render (`render.yaml`). Self-hosted fonts, strict Content Security Policy, no trackers.

## Legal checks
- **Age gate:** saving a profile needs an 18+ confirmation (not stored).
- **Fonts:** Manrope, Instrument Serif and JetBrains Mono are served from this site (SIL Open Font License), not from Google.
- **Session replay:** none. No analytics or trackers at all.
- **Marketing email:** none sent.
- **Subscriptions:** none; the app is free.
- **User uploads:** none (evidence is a link to a public repo), so no DMCA agent is needed.
- Privacy note at `/privacy`; "Delete my data" erases a profile completely.

## What changed in the December 2026 cleanup
Twelve tabs became four steps. Cut: Connect (LinkedIn outreach drafts), Future Watch (AI trend guesses), Market ML and Market scorecard (separate SAS-hackathon models that didn't feed the path), Institution view, the separate Roles, Skill gaps, Roadmap and What-if tabs (merged into Match and Path), and the duplicate React copy of the UI.

Designed and built by Bhavishay Mehndiratta. Built with help from Claude (Anthropic).
