# LinkPebble workspace

## Before and after

These are Chromium captures of the guest dashboard from the original commit `e407d40` and the redesigned workspace. The analytics captures show three HTTP redirects recorded by a disposable PostgreSQL instance. All three happened on the same UTC day.

| Viewport | Before | After |
| --- | --- | --- |
| Desktop | [1440 px](ui/before-1440.webp) | [1440 px](ui/after-1440.webp) |
| Tablet | [820 px](ui/before-820.webp) | [820 px](ui/after-820.webp) |
| Mobile | [390 px](ui/before-390.webp) | [390 px](ui/after-390.webp) |

![Redesigned LinkPebble dashboard](ui/after-1440.webp)

[Dark theme](ui/dark-1440.webp) · [Desktop analytics](ui/analytics-1440.webp) · [Mobile analytics](ui/analytics-390.webp)

## Findings and fixes

1. **Session isolation.** The original `public/app.js` parsed session JSON without recovery and retained private UI after a 401. It now checks the requesting session, clears account views and ignores old responses. The browser suite exercises malformed storage, an expired session and a delayed list response delivered after logout. `src/routes/api.js` marks API responses as non-cacheable.
2. **Edits and input validation.** The update route reused a saved destination when a client explicitly submitted an empty URL. `src/routes/api.js` now distinguishes omitted and empty destinations. `src/services/links.js` checks the PostgreSQL integer ceiling and bcrypt byte limit on new or changed passwords. Existing rows and the unlock flow are unchanged.
3. **Reporting.** Rolling windows could include part of an extra calendar day. `src/services/stats.js` preserves those windows for existing callers. The dashboard requests inclusive UTC calendar dates and compares against the same number of preceding calendar days. Today is a partial day. The report counts recorded click events. The list shows the authoritative lifetime redirect counter, which can differ if event recording lags or fails.
4. **Usability.** `public/index.html`, `public/style.css` and `public/ui.js` provide common layouts, controls, feedback and native dialogs. `public/editors.js` shares the link form between creation and editing. `public/analytics.js` supports hover, touch, arrow keys and Home/End. Press `/` outside a form to search links, or Escape to close a dialog. Theme preferences use local storage, with the operating system preference as the default.

## Verification

Checks ran locally on Node 24 with a temporary PostgreSQL 19 instance. Redis was disabled. No production credentials or services were used.

| Command | Result |
| --- | --- |
| `npm run db:migrate` | Fresh schema created |
| `npm run lint` | Passed |
| `npm test -- --runInBand` | 122 tests across 9 suites passed |
| `npm run test:integration` | 41 HTTP checks passed, including adjacent UTC days, ownership and concurrent caps |
| `node scripts/check-ui.js` with the environment below | Passed at 1440 × 900, 820 × 900 and 390 × 844 |

The browser script uses the actual Express app. It exercises guest creation, registration, login, logout, theme persistence, keyboard shortcuts, form errors, filters, sorting, pagination, creation, rules, previews, copying, QR download, editing, password gates, daily and hourly charts, custom dates, bio pages, deletion, request retries and expired sessions. It checks for page errors and horizontal overflow at captured states. It intentionally interrupts one list request and delays another to check recovery.

### Repeating the browser checks

Use a fresh local database per run. The script creates accounts, public links and clicks and leaves those records in that disposable database. Start the app with the same `BASE_URL` as the test. Restart it between widths to reset the process-local shortening limit. Install Playwright separately from application dependencies.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
export BASE_URL=http://127.0.0.1:3000
export DISPOSABLE_UI_TEST=yes
WIDTH=1440 node scripts/check-ui.js
# Repeat with WIDTH=820 and WIDTH=390 on fresh instances.
```

Set `CHROMIUM_PATH` for an existing Chromium binary and `SCREENSHOTS` for an output directory. This review used a local headless Chromium binary with both variables set. The test suite uses reduced motion. Touch emulation covers the two narrow sizes.

## Remaining work

1. Check Safari, Firefox, real touch devices, screen readers and the optional Redis path before a release. Automated tests cover the main controls and selected failures. They cannot establish complete accessibility or browser compatibility.
2. Move list filtering, sorting and pagination to PostgreSQL for large accounts. The current client fetches the existing owner list and shows six matches per page. Measure group query latency before optimizing reports. Each breakdown shows up to 20 values.
3. Consider durable event delivery for reporting and test public-IP country routing separately. Loopback requests deliberately skip external geolocation.
