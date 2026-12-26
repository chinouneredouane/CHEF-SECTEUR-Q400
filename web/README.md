# Q400 CS · Chef Secteur — Domestic Airlines (الخطوط الجوية الداخلية)

Web app for planning and checking the Q400 (DHC-8-400) pilot roster. It reads the AIMS PDF export in the browser, checks flight and duty limits, tracks training and simulator sessions, manages crew swaps and writes the monthly sector memo (note interne, in French) for the Chief Pilot.

**Live site:** https://chinouneredouane.github.io/CHEF-SECTEUR-Q400/ (the site opens behind a password screen)

Built with **Next.js 14 (React)** as a static export: no server, works offline once opened, installable on phone and computer.

## Features

| Page | What it does |
|---|---|
| Dashboard | Pilots, block hours, flight duties, violations, training, swaps; daily crew coverage; block hours per pilot |
| Roster | Month grid of all pilots; filter Captains / First Officers / TRI-TRE; highlight a flight; tap a day for report, STD, STA, release, FDP and crew on the rotation |
| Pilot rosters | Individual roster of each pilot (report, STD, STA, release, block, FDP, totals); one PDF per pilot or all selected pilots in one PDF, one pilot per page |
| Block hours | Sector block hours with each flight counted once; Captain / First Officer cross-check by day, time and route (handles F/O change en route, supervision, missing pilot); hours flown by each pilot with Captain and First Officer subtotals and total; CSV |
| Pilot page | Search by name or staff ID in the top bar; full month schedule, alerts, training, most frequent crew partners; **schedule PDF** |
| Rotations | Each flight with Captain, First Officer and positioning crew; flags wrong crew composition |
| Alerts | Rest 12 h at ALG / 10 h away, consecutive duty days, Friday off, FDP, rolling duty and block hours; CSV export |
| Training | Flights marked I / C / L / E (upper case = instructor, lower case = trainee), simulator sessions grouped as TRI + two trainees, ground training, medical codes, TRI/TRE workload |
| Audit | French internal memo (note interne) on the Domestic Airlines letterhead (logo, green and red company colours) with automatic analysis, actions requested, annexes; matching PDF |
| Swaps | Enter pilots by name or staff ID; **find all possible swaps** with every Captain or First Officer, ranked by legality; whole rotations exchanged (night-stops and duties past midnight kept together); refuses station mismatch, pilots on TEMP and personal activities (medical, ground training, simulator); before/after alerts; **message to the Programming Department** in French or English (copy / .txt); pending / approve / reject with logged override |
| Update | **Smart update** from any AIMS PDF (full month, daily update, part of a month or two months): only the days and pilots in the PDF are replaced, other pilots are kept; one roster per month with a month selector; change report before applying (flights added / removed / changed, pilots affected, sector and pilot block hours, violations before → after, new and cleared alerts); acknowledgement banner; update log with undo; rest, consecutive days and 28-day limits checked across the month change when the previous month is loaded |
| Settings | All limits and codes (TEMP = day off, awaiting licence), TRI/TRE list, backup export / import |

## Project layout

```
web/                    Next.js source
  src/app/              pages (App Router): dashboard, roster, crew, rotations, alerts, training, audit, swaps, import, settings
  src/components/       shell, lock screen, shared UI, app state (React context)
  src/lib/parser.js     AIMS PDF -> roster (pdf.js, loaded on demand)
  src/lib/rules.js      FTL rules, rotations, simulator sessions, training, diff, swap engine
  src/lib/report.js     French memo text, audit PDF and pilot schedule PDF (jsPDF, loaded on demand)
  src/lib/store.js      browser storage (replace with an API for multi-user use)
  public/               icons, manifest, pdf.js worker, encrypted sample roster
  scripts/              postbuild (offline service worker), publish (copy build to repo root), encrypt-roster
  tests/parse-test.mjs  parser check against AIMS block totals
(repo root)             built site served by GitHub Pages (generated - do not edit by hand)
```

## Develop and publish

```bash
cd web
npm ci
npm run dev          # http://localhost:3000/CHEF-SECTEUR-Q400/
npm run publish      # build + copy the static site to the repository root
git add -A && git commit -m "Update site" && git push
```

GitHub Pages setting: **Settings → Pages → Deploy from a branch → main / (root)**.

To publish a new encrypted sample roster:
```bash
node scripts/encrypt-roster.cjs roster.json <password> > /tmp/enc.js   # then save the JSON part as public/roster.enc.json
```

## Data and privacy

The PDF is read on the device and never uploaded. Roster, history, swaps and settings are stored in the browser (localStorage), one copy per device; use Settings → Export / Import backup to move data. The bundled sample roster is encrypted (AES-256-GCM, PBKDF2); a longer password gives stronger protection.
