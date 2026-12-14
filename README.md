# QLD Parks Passport

A digital passport for Queensland national parks. Check in with a date and a photo, collect the park stamp, and keep who you went with and your memories.

- `index.html` is the showcase website.
- `app/` is the working prototype. See `app/README.md` for how it is built.

## Links

- Website: https://preeyaries.github.io/national-park-passport-QLD/
- App prototype: https://preeyaries.github.io/national-park-passport-QLD/app/
- Figma design: https://www.figma.com/design/vDgz9XXeqx9uj3zb79TLy3 (8 mobile screens and all 116 booklet pages)

## Real accounts with Supabase

The app runs in demo mode out of the box. To turn on real accounts, stored visits and photos, friend tag requests and a shared public feed, follow [supabase/SETUP.md](supabase/SETUP.md).

## Run locally

Open `index.html` in a browser, or run `python -m http.server 8000` in this folder and open http://localhost:8000

## Publish with GitHub Pages

In the repository on GitHub, open Settings, then Pages. Under "Build and deployment" choose "Deploy from a branch", pick `main` and `/ (root)`, then save. The site appears at `https://<username>.github.io/<repository>/` and the app at `/app/`.

## Status

Student prototype. Accounts, tagging and the public feed run on Supabase once it is connected, and as a browser-only demo before that. Not affiliated with the Queensland Parks and Wildlife Service.
