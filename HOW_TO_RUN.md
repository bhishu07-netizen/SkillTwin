# SkillTwin — how to run it (and plug in Gemini)

## 1. Start the app (2 minutes)
Needs **Python 3.10+**. Nothing else.

| OS | Command (from this folder) |
|---|---|
| Windows | double-click `run.bat` (or run it in a terminal) |
| Mac / Linux | `./run.sh` |

Open **http://localhost:5000**. Tap **Try the demo profile**, tick the 18+ box and press **Save and verify**.
Manual way: `cd backend && pip install -r requirements.txt && python app.py`.

## 2. Add your Gemini API key (optional — the app works without it)
1. Get a free key: https://aistudio.google.com/apikey
2. Copy `.env.example` to **`backend/.env`** and replace `paste_your_key_here` with your key:
   ```
   GEMINI_API_KEY=your_real_key
   ```
   (or set the env var instead — Windows PowerShell: `$env:GEMINI_API_KEY="your_key"`; Mac/Linux: `export GEMINI_API_KEY=your_key`)
3. Check it: `cd backend && python check_gemini.py` → should print **WORKING**.
4. **Restart** the app (`Ctrl+C`, then run it again). Confirm: http://localhost:5000/api/ai/status → `{"configured": true, ...}`.

Security: the key lives only on the server. It is never sent to the browser, never logged, and `.env` is git-ignored. **Never paste the key into the HTML/JSX files or share it in chat/screenshots.**

### What Gemini does — and doesn't
- **With a key:** plain-language explanations of test results and AI re-wording of answers in the Path tab's Ask box (discarded automatically if it changes any number).
- **Without a key / on any error:** those fall back to the calculated text. **Scores, role fit, gaps, the path and verification never use an LLM** — they work identically with or without Gemini.
- Different model: the default is `gemini-3.6-flash`. To use another one, set `GEMINI_MODEL=<model id>` in `.env` (for example `gemini-2.5-flash`).

## 3. Demo flow (about 3 minutes)
1. **You**: try the demo profile (or paste a CV and press **Pick out skills**), set each level, tick 18+, **Save and verify**.
2. **Verify**: take the adaptive **Python** or **SQL** test. You get a demonstrated level, a confidence score and a badge. Optionally add a GitHub repo as evidence.
3. **Match**: every role's fit from your *verified* levels, next to what your claims alone would give. Pick a target role to see its gaps.
4. **Path**: the dependency-ordered learning path, the three best next moves by fit gain, and an hours-per-week slider. Ask "why X before Y?" in the box at the bottom.

## 4. Put it online
It runs on Render's free plan from `render.yaml`: push to `main` on GitHub and Render redeploys. Set `GEMINI_API_KEY` in the Render dashboard (Environment) for AI wording. The free plan sleeps after 15 minutes idle, so the first visit can take about a minute, and its disk is wiped on restart (profiles then rebuild from the visitor's browser; test results need a retake). For lasting data add a persistent disk and set `SKILLTWIN_DB` to a path on it.

## 5. Security
CSP and other security headers on every response, per-IP rate limits, a per-profile token for every profile request, a code sandbox with allow-listed imports and a hard timeout, and no secrets in the repo. "Delete my data" at the bottom of the app erases a profile completely (`DELETE /api/candidates/<id>`).

## 6. Tests
`cd backend && pip install pytest && python -m pytest tests -q` (179 tests).

## Honest limits
Role/skill data is an **illustrative sample** (7 roles, 37 skills), not live O*NET/ESCO/job postings. Only **Python and SQL** are assessable. GitHub/Gemini paths depend on your network and key. No recruiter view yet. Flask + SQLite (FastAPI/Postgres is the scale-up path).

## Troubleshooting
- *Port 5000 in use* → stop the other app (on Mac, turn off AirPlay Receiver) or change the port at the bottom of `backend/app.py`.
- *The chip at the top right says "Offline"* → the server isn't running; start it and open http://localhost:5000.
- *Gemini features say "not configured"* → key not found: check the file is `backend/.env`, no spaces around `=`, then restart.
- *Gemini "did not return a result"* → key invalid, quota exhausted, or no internet; run `python check_gemini.py`.
