# QLD Parks Passport

A digital stamp passport for Queensland national parks. Check in at a park with the date and a photo, and the park's stamp is inked into your booklet next to who you went with and what you want to remember. Inspired by the national park passport booklet used in Thailand.

**[Live app](https://preeyaries.github.io/national-park-passport-QLD/app/)** · **[Project website](https://preeyaries.github.io/national-park-passport-QLD/)** · **[Figma design](https://www.figma.com/design/vDgz9XXeqx9uj3zb79TLy3)**

![Tests](https://github.com/Preeyaries/national-park-passport-QLD/actions/workflows/test.yml/badge.svg)

![The passport opened at the first region page](docs/screenshots/passport-index.jpg)

## What it does

| | |
| --- | --- |
| ![A park's two pages](docs/screenshots/park-pages.jpg) | **A booklet, page by page.** 50 Queensland parks across 8 regions, each with its own two-page spread. The left page shows the place and things to do. The right page is the visit record: stamp, date, your photo, who came along and your memories in handwriting. |
| ![Check-in form](docs/screenshots/check-in.jpg) | **Check in to collect the stamp.** Date, photo, activities and a note. Tag friends with `@username` and they get a request to add the same stamp. Each visit is private unless you choose to post it. |
| ![Park map](docs/screenshots/map.jpg) | **See the whole state.** Every park is a pin in its region's ink colour. Stamped parks fill in, nearby pins group together until you zoom in. |
| ![My year recap](docs/screenshots/my-year.jpg) | **Your year in parks.** Parks stamped, regions visited, secret stamps, a stamps-by-month chart and highlights. |
| ![Share images](docs/screenshots/share-images.jpg) | **Share a stamp or your year.** Story-sized images drawn on a canvas, sent to the phone's share sheet. |

Also included:

- **Secret stamps** for seasons and special moments, such as whale season at K'gari or glow-worms after dark at Springbrook, plus milestones at 10, 25 and 50 parks
- **Verified visits.** A photo's location, or the phone's location at the park, marks the stamp as verified. Only the result is kept, never the coordinates
- **Accounts** with email and password, email confirmation, password reset and Google sign-in
- **A community feed** of visits people chose to share
- **Works offline.** Install it on a phone, open it without signal, and check-ins sync when you are back in range
- **Real park photos** loaded from Wikipedia at run time, each with its author and licence

## Tech stack

| Part | Choice | Why |
| --- | --- | --- |
| Front end | HTML, CSS and plain JavaScript, no build step | Loads fast, runs from any static host, easy to read |
| Hosting | GitHub Pages | Free static hosting straight from the repo |
| Backend | Supabase: Postgres, Auth and Storage | Real accounts and photo storage without running a server |
| Security | Postgres row level security | Every rule about who can read or change what lives in the database |
| Map | Leaflet, OpenStreetMap tiles, Leaflet.markercluster | Open data and no API key |
| Offline | Service worker and web app manifest | Installable app, cached pages and an offline check-in queue |
| Images | Canvas API | Share images drawn with the app's own fonts |
| Tests | Node's built-in test runner, PGlite | Logic and database rules tested without a browser or a live database |
| Design | Figma | 8 mobile screens and all 116 booklet pages |

## How it fits together

```mermaid
flowchart LR
  subgraph Browser
    UI[app.js<br/>booklet, map, year, feed]
    Cloud[cloud.js<br/>Supabase layer]
    SW[sw.js<br/>offline cache]
    Q[(offline queue<br/>localStorage)]
  end
  subgraph Supabase
    Auth[Auth<br/>email and Google]
    DB[(Postgres<br/>profiles, visits, tags<br/>row level security)]
    Files[(Storage<br/>private photos)]
  end
  UI --> Cloud
  Cloud --> Auth
  Cloud --> DB
  Cloud --> Files
  Cloud <--> Q
  UI --> Wiki[Wikipedia API<br/>park photos]
  UI --> OSM[OpenStreetMap<br/>map tiles]
  SW -.caches.-> UI
```

Without Supabase settings the app runs in **demo mode**: accounts, stamps and posts stay in the browser, with two demo friends (`@mali` and `@tomq`) to try tagging. Adding a Supabase URL and key in `app/js/config.js` switches on **cloud mode**. See [supabase/SETUP.md](supabase/SETUP.md).

## Data model and security

| Table | Holds | Who can read | Who can change |
| --- | --- | --- | --- |
| `profiles` | Username for each account | Everyone | Only the owner |
| `visits` | One stamp per user per park: date, activities, photo path, note, public flag | The owner, everyone if public, and a friend tagged in it | Only the owner |
| `tags` | Friend tag requests: pending, accepted or declined | Only the two people involved | Sent from your own visit, answered only by the friend |
| `photos` bucket | Visit photos in a folder per user | Whoever can read a visit that uses the photo | Only the owner, inside their own folder |

A friend never receives a stamp, or appears linked to a visit, without accepting the tag. Visit dates cannot be in the future.

## Tests

```bash
npm install
npm test
```

25 tests run on every push with GitHub Actions:

- `tests/app.test.js` covers park data, stamps and secret stamps, sign-up and sign-in, friend tags, the feed, map filters and the year recap
- `tests/cloud.test.js` runs the Supabase layer against a fake client: loading, saving with photos, accepting tags, the offline queue and the feed
- `tests/verify.test.js` builds photos with GPS data and checks the visit check reads them correctly
- `tests/rls.test.mjs` runs `supabase/schema.sql` in PGlite, an in-memory Postgres, and checks every access rule as different users

## Project structure

```
index.html              project website
app/
  index.html            the app
  js/data.js            parks, regions, map pins, secret stamp rules
  js/verify.js          visit check from photo or phone location
  js/app.js             booklet, check-in, map, year, feed, demo accounts
  js/cloud.js           Supabase sign-in, sync, tags, feed, offline queue
  js/share.js           share images
  js/config.js          Supabase URL and key (empty means demo mode)
  sw.js                 offline cache
  manifest.webmanifest  install settings and icons
supabase/
  schema.sql            tables, access rules, photo bucket
  SETUP.md              how to connect a Supabase project
tests/                  automated tests
docs/screenshots/       images for this README
```

## Run locally

```bash
python -m http.server 8000
```

Then open http://localhost:8000/app/ for the app, or http://localhost:8000 for the website.

## What is next

- Move the visit check to the server and test it against the official park boundaries (CAPAD dataset), so it cannot be faked from the browser
- Grow from 50 parks to every national park in Queensland, then other states
- Real event listings near each park
- A park manager view for running seasonal secret stamps

## Credits

- Park photos from Wikimedia Commons, credited under each photo in the app
- Map data © OpenStreetMap contributors
- Fonts: Big Shoulders Display, Albert Sans, DM Mono and Caveat from Google Fonts
- An independent student project by [Preeyanan](https://github.com/Preeyaries). Not affiliated with or endorsed by the Queensland Parks and Wildlife Service.
