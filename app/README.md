# QLD Parks Passport

A clickable prototype of a national parks passport for Queensland, Australia.
Check in to a park with a date and a photo, collect its stamp, and unlock secret stamps.

## Run it

No build step and no dependencies.

- Quick way: double-click `index.html` to open it in a browser.
- Local server (recommended): run `python -m http.server 8000` in this folder, then open http://localhost:8000
- VS Code: right-click `index.html` and choose "Open with Live Server".

## Files

| File | What it holds |
| --- | --- |
| `index.html` | Page structure |
| `css/styles.css` | Design tokens (light and dark theme) and all styles |
| `js/data.js` | Regions, parks, activities, sample events, secret stamp rules |
| `js/app.js` | State, rendering, check-in form, stamp drawing, secret stamp checks |

## How secret stamps work

Each park in `js/data.js` can carry a `secret` object:

- `m: [7,8,9,10]` unlocks when the visit month is in the list (seasonal stamp)
- `a: 0` unlocks when the activity at that index is ticked at check-in

Collection stamps (first stamp, five parks, full region page) live in `GLOBAL_SECRETS`.

## Known limits

- Nearby events are sample listings, not real events.
- Park names and activities were written from general knowledge. Check them against the Queensland Parks website before real use.
- No GPS check yet, so a visit is not verified.
- Stamps and photos are saved in `localStorage` in one browser only. There are no accounts and no sync.

## Next steps

1. Add a backend (for example Node.js with Express and MongoDB) for accounts and synced visits.
2. Verify visits with GPS or photo EXIF location against park boundaries (CAPAD dataset).
3. Queue check-ins offline and sync later, because many parks have no signal.
4. Replace sample events with real listings.
5. Add New South Wales, Victoria and the other states.

## Booklet layout

- Front pages: a stamp index with every park, six slots per page.
- Park pages: each park has its own two pages. The left page shows the park picture and name. The right page is the visit record with the stamp, date, your photo, who you went with and your memories.

## Park photos

By default the app loads each park's lead photo from its English Wikipedia article when the page opens (`USE_WIKIPEDIA_PHOTOS = true` in `js/data.js`).

- Needs an internet connection. The result is cached in `localStorage`, so later visits are instant.
- The author and licence are shown under each photo with a link to the source. Keep that credit line. Most of these photos are Creative Commons and require attribution.
- A park whose article has no photo keeps the drawn placeholder.
- If an article title is wrong for a park, fix it in the `WIKI` map in `js/data.js`.

To use your own picture for a park, put the file in the `images` folder and map it. Your own entry always wins over Wikipedia:

```js
const PHOTOS = { lamington: 'images/lamington.jpg', noosa: 'images/noosa.jpg' };
```

## Verified visits

A visit can be marked **✓ Verified** in two ways, both in the check-in form:

- **Photo location.** When you choose a photo, the app reads its GPS position and date from the EXIF data. If it was taken inside the park, the visit is verified, and the visit date is set to the day the photo was taken.
- **Phone location.** **Check my location now** asks the browser for your position. If you are inside the park, the visit is verified.

Each park has a pin and a radius (`COORDS` in `js/data.js`, `VERIFY_RADIUS_KM` in `js/verify.js`). Only the result (`photo` or `gps`) is saved, never the coordinates. The check runs in the browser, so it stops casual cheating but is not tamper-proof. A stronger version would run on the server against the official park boundaries.

Some phones remove the location from photos when they are shared or uploaded. On an iPhone, the photo keeps its location only when location access for the Camera is on.

## Install on a phone and use it offline

The app is a Progressive Web App (PWA).

- **Android (Chrome)**: open the app, then tap **Install app** next to the sign-in button, or use the browser menu and choose **Install app**.
- **iPhone (Safari)**: tap **Share**, then **Add to Home Screen**.
- **Offline**: after the first visit the app opens without signal. The passport, park pages and check-ins all work. Map tiles and park photos you have already seen stay available, new ones need signal.
- **Check-ins without signal when signed in**: they are saved on the device, marked **Waiting to sync**, and sent to your account when the signal comes back.

Files: `manifest.webmanifest` (name, colours, icons), `sw.js` (offline caching), `icons/`. When you add a new app file, add it to `SHELL_FILES` in `sw.js` and bump `VERSION`.

## My year

The **My year** tab sums up one calendar year: parks stamped, regions visited, secret stamps, a stamps-by-month chart, first and latest stamp, and the region with the most stamps. Switch years with the year buttons. **Share my year** makes a story-size image, showing the stamps themselves when there are six parks or fewer, or a list of park names when there are more.

## Share image

On a stamped park's visit record, **Share image** makes a 1080 × 1920 picture (story size) with the photo, the stamp, the park name, the date, who you went with and your memories. On a phone it opens the share sheet. On a computer it shows a preview with a download button. The drawing code is in `js/share.js`.

## Map

The **Map** tab shows every park as a pin in its region's ink colour. Filled pins are parks you have stamped, hollow pins are parks still to visit. Filter by all, visited or not yet, and tap a pin to open that park's pages.

- Built with [Leaflet](https://leafletjs.com) and OpenStreetMap tiles, so it needs an internet connection. Offline, the tab still lists the parks.
- Pin positions are approximate and live in `COORDS` in `js/data.js`.

## Accounts, tagging and the public feed

The app has two modes, picked automatically from `js/config.js`.

| | Demo mode (config empty) | Cloud mode (Supabase connected) |
| --- | --- | --- |
| Sign in | Email and password, password kept as a hash in the browser | Email and password with email confirmation and password reset, or Google |
| Where data lives | This browser (`localStorage`) | Supabase database and private photo storage |
| Demo accounts | `@mali` and `@tomq` | None |

In both modes:

- **Tag friends** in "Who did you go with?" with `@username`. The friend gets a **tag request**. The stamp goes into their passport only after they accept, marked "Stamp shared by @you".
- **Public or private** is chosen per visit. The default is private.
- **Community tab** lists public posts. Tap a username to see only that person's posts.

To switch on cloud mode, follow `../supabase/SETUP.md`.

### Files for cloud mode

| File | What it does |
| --- | --- |
| `js/config.js` | Supabase project URL and anon key. Empty means demo mode |
| `js/cloud.js` | Sign-up, sign-in, password reset, loading and saving visits, photo upload, tag requests, public feed |
| `../supabase/schema.sql` | Tables, row level security rules and the photo bucket |
