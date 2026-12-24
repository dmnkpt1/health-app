# Medkartka — a family health folder

[Українська версія](README.md)

Medkartka is a phone app where a family keeps medical documents (lab results, ultrasounds, discharge
summaries), follows lab values over time, and pulls up the right things for a doctor in a few taps.
It is designed for users aged 55+: large text, large buttons, and no gesture-only actions.
The interface is in Ukrainian.

**All data stays on the phone.** There is no server, no sign-up, no analytics and no ads. Data leaves the
device in only two cases, and the user starts both: an encrypted backup file the user saves themselves, and
(optional) recognition of a lab form through the Claude API, which asks for confirmation every time.

**The app does not diagnose.** It only marks values as "outside the lab's reference range" or "unusual for
you" and suggests discussing them with a doctor.

<p>
  <img src="docs/screenshots/02-home.png" width="200" alt="Home: reminders and items worth attention">
  <img src="docs/screenshots/04-biomarker.png" width="200" alt="Biomarker chart with lab range, personal corridor and medication">
  <img src="docs/screenshots/06-doctor-topic.png" width="200" alt="Show-the-doctor mode">
  <img src="docs/screenshots/09-review.png" width="200" alt="Reviewing recognized values">
</p>

<sub>Screenshots use invented demo data.</sub>

## Features

- **Documents.** Photos or PDFs (several pages per document), type, date, clinic, body areas, notes.
  Search and filters; long lists scroll smoothly. On Android you can send a file to the app via "Share".
- **Biomarkers.** Values from lab forms (entered by hand or recognized) are charted with the lab's reference
  band. Units are converted to one scale. Home shows the values worth attention.
- **Show the doctor.** Topics by body area ("Thyroid", "Blood", …), "All blood tests", "Last year". Each
  topic has key values, current medications, documents and a **1–3 page PDF** generated on the device.
- **Medications and events.** "Taking now" / "Earlier", diagnoses, procedures. Events appear on biomarker charts.
- **Reminders.** For example, "repeat the test in 3 months"; the app suggests one automatically after a
  medication starts. Each reminder has "Done" / "Later" and **"Add to calendar"** (.ics).
- **Personal corridor.** If a value is within the lab range but clearly differs from your previous values,
  a soft "Unusual for you" note appears.
- **Recognition (optional).** With a Claude API key, the app reads values from a photo. You check each row
  against the original and press "Confirm".
- **Several profiles** (mom, dad, child) on one phone.
- **Demo data.** Settings → "Демо-дані" adds a separate "Демо" profile with an invented two-year history
  (ferritin after an iron course, TSH, two thyroid ultrasounds). One button removes it; your profiles are untouched.
- **Backup**: a single file encrypted with your password (AES-256-GCM, PBKDF2 with 600,000 iterations),
  restorable on a new phone.
- **Works offline**: after the first visit the app installs as a PWA.

## Installing on a phone

1. Open the app URL (GitHub Pages, `https://<user>.github.io/health-app/`).
2. **iPhone (Safari):** Share → "Add to Home Screen". **Android (Chrome):** ⋮ menu → "Install app".
3. Enter a profile name and take a photo of the first document.
4. Make a backup about once a month (Settings → Backup) and save the file to Files / Google Drive.
   **Write the password down**: the backup can't be opened without it.

### Recognition (optional)

1. Create a key in the [Claude Console](https://console.anthropic.com/) → API Keys. Setting a spend limit
   on the key is a good idea.
2. Settings → "Розпізнавання документів" (document recognition) → paste the key → save.
3. When adding a document, turn on "Розпізнати показники" (recognize values). The app asks for confirmation
   before sending, then shows a review screen.

The key is stored only on the phone and is never included in backups.

## For developers

Stack: React 18 + TypeScript (strict) + Vite, vite-plugin-pwa (custom service worker), Tailwind CSS,
Dexie (IndexedDB), Recharts, pdf.js, Web Crypto, fflate, Vitest, Playwright, axe-core.

```bash
npm install
npm run dev        # local development
npm run build      # production build into dist/
npm run test       # unit tests (Vitest)
npm run test:e2e   # e2e: Chromium 390×844 (Android) and WebKit 393×852 (iPhone), incl. axe audit
npx playwright test --project=mobile-webkit   # Safari/WebKit only
npm run lint       # ESLint + tsc
npm run size       # JS size (gzip) < 420 KB
SCREENSHOTS=1 npx playwright test screenshots   # refresh docs/screenshots
```

- Specification: [`docs/SPEC.md`](docs/SPEC.md) (Ukrainian); project rules: [`CLAUDE.md`](CLAUDE.md);
  per-phase plans and PR descriptions: [`docs/plans/`](docs/plans/).
- All UI strings live in `src/i18n/uk.ts`; code identifiers are in English.
- Tests use invented data only (`tests/fixtures/`). Real medical documents (`samples/`) are git-ignored.
- Deploy: GitHub Actions → GitHub Pages on push to `main` (`.github/workflows/deploy.yml`).
- Production CSP: `default-src 'self'; connect-src 'self' https://api.anthropic.com
  https://api.dropboxapi.com https://content.dropboxapi.com`. There are no other external requests, and every e2e
  test checks this. Dropbox is a [trial](docs/plans/dropbox.md), off while `DROPBOX_APP_KEY` is empty.

### Layout

```
src/
  app/          shell: routes, navigation, profiles, toasts
  pages/        screens
  components/   shared components (chart, page viewer, dialogs…)
  db/           Dexie schema and repositories
  domain/       pure logic: search, units, reference ranges, trends, personal corridor, reminders
  extract/      recognition: Claude API, matching names to the dictionary
  backup/       encrypted backup
  pdf/          doctor PDF (no libraries)
  data/         biomarker dictionary, document types, body areas
  i18n/uk.ts    all UI text
```
