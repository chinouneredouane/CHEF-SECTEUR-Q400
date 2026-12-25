# Q400 CS · Chef Secteur

A web app for planning and checking the DHC-8-400 (Q400) pilot roster. It reads the AIMS PDF export directly in the browser. It has no server and no build step, so it can be hosted free on GitHub Pages.

## Features

| Area | What it does |
|---|---|
| **Daily update** | Drop the AIMS *Crew Schedule – Flight Details Narrow Format* PDF. The app reads every pilot and checks each pilot's block total against the AIMS `BLOCK >` figure. It lists every change against the current roster day by day, then applies the update when you confirm. You can undo any update. |
| **Dashboard** | Pilots, block hours, flight duties, violations and pending swaps. Daily crew coverage (flying, standby, SIM/ground, off) and block hours per pilot. |
| **Roster grid** | Month view of all pilots, filtered by CP/FO or name. Highlight a flight number to see everyone flying it. Click a day to see times in Z and LT, report and release, FDP, duty and the other crew on that rotation. |
| **Rotations** | Each flight by date with its captain, first officer and positioning crew. A flight is flagged when it does not have exactly 1 CP and 1 FO. You can search one flight number across the month. |
| **Pilot page** | Block, duty, duty days, days off, Fridays off, a month timeline, alerts and the pilots they fly with most. |
| **Alerts** | Rest, FDP, rolling duty and block hours, consecutive duty days and Friday off. Each alert shows its calculation. Exports to CSV. |
| **Training** | Flights with a training code (`I` instruction, `C` check, `L` line training, `E` examination; upper case = instructor/examiner, lower case = trainee), SIM/SIMI sessions, ground training (QT4, ESET, ED, PER4, DGR, CRM, TCAS, PBN, CARA, MELC, PCFM, SUR1, SUR9…), medical (VM) and other codes. Shows training load per day, each TRI/TRE's workload, and the crew who flew each training flight together. |
| **Pilot search** | Type a name or staff ID in the top bar to open that pilot's full schedule. **Export schedule PDF** gives a landscape A4 schedule: report, STD, STA and release in Z and LT, block, FDP, training codes and alerts. |
| **Sector audit** | An internal memo in French (note interne) for the Chief Pilot, written in formal administrative language: summary, automatic observations, Captain and F/O utilisation, rule compliance, violations to correct, TRI/TRE training workload and a per-pilot table, with a signature block. **Export audit PDF** creates the A4 report. |
| **Simulator sessions** | Pilots in the simulator at the same time form one session: one TRI/TRE (SIMI) and two trainees (SIM). The trainees can be a Captain and a First Officer, two Captains or two First Officers. Sessions with no instructor, no trainee, one trainee or two instructors are flagged. They are counted per session, not per pilot, in Training, the dashboard and the audit memo. |
| **Swaps** | A pilot asks to exchange one or more days with another pilot of the same rank and aircraft type. The app runs the swap on both rosters first and shows each new or cleared alert. A request can be saved as pending, approved or rejected. Approving a swap that creates a violation needs an explicit override, which is logged. |
| **Settings** | Every limit and roster code can be edited. Backup export and import as JSON. |

## Default rules (editable in Settings)

- Report 75 min before STD; release 30 min after STA (0 min after a positioning flight).
- Minimum rest 12 h at the home base (ALG), 10 h away from base. Rest = next report − previous release.
- At most 6 consecutive duty days, counted by local calendar day.
- At least 1 Friday off per roster period.
- FDP 13 h − 30 min per sector after the 2nd, minimum 9 h.
- Duty limits: 60 h / 7 days and 190 h / 28 days. Block limit: 100 h / 28 days. These are rolling windows inside the loaded roster only.
- Standby counts as duty.
- Pilots are shown as Captain or First Officer. TRI/TRE instructors: KADDECHE, TOUAZI, SOUCI, ZABI, DJEMLI. The list is editable in Settings.
- RLH, ROFF and TEMP are days off. TEMP = a pilot awaiting his licence after a qualification. AVLB and EOS are neutral: neither duty nor day off. Every other code (VM, DGR, QT4, ESET, OWN, …) counts as a duty day.

## Daily roster update

Importing a new AIMS PDF **replaces the roster completely**. The old duties, swap requests and update history are erased, and every page (dashboard, roster, rotations, alerts, training, audit) is rebuilt from the new PDF. Settings and the TRI/TRE list are kept. Before you confirm, the preview shows the pilots read, the block-hour check against AIMS and the changes compared with the current roster.

## Offline use

The app works without internet once it has been opened online one time on a device:

- Every file is cached on the device by a service worker (`sw.js`): the pages, the PDF reader (pdf.js), the PDF export tools (jsPDF) and the fonts, all bundled in `vendor/`.
- **Install it** like an app: on a phone, open the site and choose *Add to Home Screen* (Safari) or *Install app* (Chrome); on a computer, use the install icon in the address bar.
- Offline you can unlock, browse, import a new PDF and export PDFs. An "Offline" badge shows in the top bar.
- After a change is pushed to GitHub, the next visit while online loads the new version. Raise `VERSION` in `sw.js` when you add files.

## Run locally

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

## Publish on GitHub Pages

1. Push these files to `main`.
2. In the repository, go to **Settings → Pages → Source: Deploy from a branch → main / (root)**.
3. GitHub publishes the site again after every push. The site will be at `https://chinouneredouane.github.io/chef-secteur-q400/`.

GitHub Pages from a **private** repository needs a paid GitHub plan (Pro, Team or Enterprise). Even then the website itself is public to anyone with the link, unless the account is on GitHub Enterprise Cloud with private Pages. Alternative: download the repository and open `index.html` locally, or run it with `python3 -m http.server`.

```bash
git init && git add . && git commit -m "Q400 Crew Ops"
git branch -M main
git remote add origin https://github.com/chinouneredouane/chef-secteur-q400.git
git push -u origin main
```

## Data and privacy

The PDF is read in the browser with pdf.js and is never uploaded. The roster, history, swap requests and settings are stored in the browser's `localStorage`. So each computer has its own copy; use **Settings → Export backup** to move data between machines.

### Password and encrypted roster

The app opens behind a password screen. The roster shipped with the site (`data/roster.enc.js`) is encrypted with AES-256-GCM, using a key derived from the password with PBKDF2-SHA256 (600,000 iterations). The password itself is not stored anywhere in the repository. To publish a new roster:

```bash
node tools/encrypt-roster.cjs roster.json <password> > data/roster.enc.js
```

(`roster.json` = the JSON from `tests/parse-test.cjs` or from **Settings → Export backup** → `roster`.)

Two limits to know. A short numeric password can be guessed by trying all combinations against the encrypted file, so a longer password with letters gives real protection. And a roster imported in the browser is kept unencrypted in that browser's storage.

### Moving to multi-user

All reading and writing goes through `js/store.js`. To share one roster between planners, replace that file with calls to a backend such as Supabase, Firebase or your own API. The parser (`js/parser.js`) and the rules engine (`js/rules.js`) are pure functions and need no change.

## Project layout

```
index.html            app shell
sw.js                 offline cache (service worker)
manifest.webmanifest  install as an app
vendor/               pdf.js, jsPDF, AutoTable and fonts (bundled for offline use)
icons/                app icons
css/app.css           design
js/parser.js          AIMS PDF → roster (browser + Node)
js/rules.js           FTL rules, rotations, diff, swap engine (browser + Node)
js/store.js           persistence (localStorage)
js/app.js             interface
data/roster.enc.js    January 2027 sample (encrypted)
tools/encrypt-roster.cjs  encrypt a roster for publishing
tests/                Node checks
```

## Tests

```bash
npm i pdfjs-dist@3.11.174
node tests/parse-test.cjs path/to/roster.pdf out.json   # block totals must match AIMS for every pilot
node tests/rules-test.cjs out.json                      # alerts, rotations, swap, diff
```

## Data model

```js
roster = {
  period: { from: '2027-01-01', to: '2027-01-31', days: 31 },
  source, importedAt, timesUTC: true,
  crews: [{
    id: '40542', name: 'DJEMLI, REDA', rank: 'CP', type: 'DH8D', aimsBlock: '71:05',
    codes: ['2206', 'SBY', ...],          // one per day; '>' = continuation of a duty after midnight
    acts: [{ kind: 'FLT'|'SBY'|'SIM'|'SIMI', flt: '2206', day: 0,
             start: ISO-UTC, end: ISO-UTC, route: ['ALG','ORN','TMR','ORN','ALG'],
             dh: false, block: 505, spanDays: [0, 1] }]
  }]
}
```

## Limits of the PDF reader

- It is built for the AIMS narrow format used by Tassili Airlines. A pilot's row starts with `ALG DH8x CP|FO`. Other layouts need small changes in `parser.js`.
- The PDF has no report times; the app applies the report and release settings.
- Ground activities (VM, QT4, ESET, …) have no times in the PDF, so they count as duty days but not as duty hours.
- A duty that runs past the last day of the roster ends in the next month's PDF.
