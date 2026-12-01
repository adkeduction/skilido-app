# Skilido One (demo)

Mobile-first Skilido website. Every visit starts at the Skilido sign-in; after sign-in the dashboard opens. Static files only: `index.html`, `styles.css`, `app.js`, `reference.css`, `assets/`. No backend. Current website: https://one.skilido.com/. This workspace prepares the reference-design release.

## Run locally
```bash
python3 -m http.server 4321
```
- Site: http://localhost:4321
- Side-by-side laptop and phone review: http://localhost:4321/showcase.html (review only, don't deploy)

## Demo sign-in
- Email `demo@skilido.com` or mobile `9848012345`, password `Skilido@2026`
- Or tap "Continue with the demo account"
- "Keep me signed in" keeps the session after the tab closes; otherwise it ends with the tab. Credentials are checked in the browser only.

## Inside Skilido (designed demo pages, sample data)
| Product | Routes |
|---|---|
| Learn · 3L learning ecosystem | `#/learn/overview`, `stories`, `leap`, `assess` (quizzes, self-check, activities), `home` |
| Ayati Academy · teacher training and certification (teachers only) | `#/ayati/overview`, `programs`, `modules`, `live`, `certificates` |
| Skill Passport | `#/passport/overview`, `skills`, `timeline`, `journey`, `recs`, `badges` |
| LifeLab | `#/lifelab/challenges` (stars, deadlines, submit), `open` (join), `post` |

## Platforms (open their own landing page directly, no role screens)
| Platform | URL |
|---|---|
| FLY | https://fly.skilido.com/ |
| FLY Bazaar | https://fly.skilido.com/bazaar |
| Spotlight | https://spotlight.skilido.com/ |
| Family Club | https://club.skilido.com/ |

AP LEAPs has been removed. All links are in the `PLATFORMS` object at the top of `app.js`.

## Main tabs per role (laptop site)
| Role | Tabs |
|---|---|
| Parent | Home, My School, Learn, Skill Passport, LifeLab, FLY Bazaar, Icons Club |
| Student | Home, Learn, FLY, FLY Bazaar, Skill Passport, LifeLab |
| Teacher | Teacher Training (My training, Assignments, Workshops, Resources, Certificates) |

The laptop design is the original one (v121). The 30 Nov plain "student and family workspace" redesign was taken out on 1 Dec; its files are kept in `.backup-v125-redesign/` and the original files in `.backup-v121-original/`. When a role's tabs don't fit the header, it tightens in two steps (`fitNav` in `app.js`, `.gnav.fit-1/.fit-2` in `one.css`).

FLY, FLY Bazaar and Icons Club tabs open the platform through the sign-in hand-off. The server refuses a FLY hand-off for a parent (`students_only`); parents get FLY Bazaar. Profile stays in the account menu.

## Phone app (`m/`), from the Skilido One Demo artifact
On screens up to 767 px wide, parents and students get the artifact's app after a real sign-in: splash and welcome screens on the first visit, then For you / Learn / FLY / Club / Bazaar worlds, Explore, My Activity, Alerts and Profile. Laptops keep the desktop site.
- `m/m.js` loader (mounts the app in a shadow root so it can't clash with the desktop CSS), `m/m-core.js` the app, `m/m.css`, `m/m-polish.css` (layout fixes on top of the artifact's styles), `m/m-props.css`, `m/sprites.svg`, `m/art/`.
- Roles: parents see For you, Learn, Club and Bazaar (FLY is read-only: the child's progress, plus "Hand the phone to…"); students see For you, Learn, FLY and Bazaar (no Club); teachers and administrators keep their portals for now.
- The signed-in name, children, class and school come from the account. FLY, Club and Bazaar content is still the artifact's sample content until the backend phase connects those platforms.
- Phone pieces, each in its own shadow root and loaded only on phones: `m/m-signin.js` (artifact sign-in and Add a child, running door.js's real logic), `m/m-portal.js` (teacher and admin screens), `m/m-lesson.js` (lesson player), `m/m-hub.js` (FLY, FLY Bazaar and Icons Club data).
- Data: Learn, Skill Passport, Alerts and My Activity read the deployed learn service. FLY, Bazaar and Club read the hub: `GET /api/hub` and `POST /api/hub/act` on the staging server (`staging/hub.mjs`, tests `node staging/tests/hub.mjs`). The production hub (`supabase/functions/hub`) and the FLY and Club adapters (`supabase/platform-adapters/`) are written but not deployed; they need approval, secrets and a check against the live schemas (see `supabase/platform-adapters/README.md`).
- Rebuild the app core from the artifact: `build_mobile.py`, then `patch_roles.py`, `patch_learn.py`, `patch_passport.py`, `patch_hub.py`, `patch_feel.py` (all in `m/tools/`); the result matches `m/m-core.js` exactly.
- `m/tools/build_mobile.py` reproduces the first port from the artifact (`m/src-art.*`, made by `m/tools/extract.py`); after that, edit `m/m-core.js` and `m/m.css` directly.
- Bump `?v=` on the `m/m.js` tag in `index.html` after any change in `m/`.

## Deploy (only after approval)
Upload `index.html`, all `.css` and `.js` files, `assets/` and `m/` (without `m/src-art.*` and `m/tools/`) to the root of a subdomain. When files change, bump `?v=` on the CSS and JS links in `index.html`.

## Ecosystems in place (FLY, FLY Bazaar, Icons Club, Spotlight) · testing build, 1 December 2026
Tapping FLY, FLY Bazaar or Icons Club (laptop header tabs; phone world tabs and Explore tiles) or a Spotlight link shows that ORIGINAL app inside Skilido One. Skilido's own design is unchanged: on a laptop the world fills the page under the Skilido header, and on a phone it sits above the bottom dock (tapping the dock goes back). A colour wash in the world's colour plays on the way in. Each world stays loaded, so its state is kept. Routes: `#/x/fly`, `#/x/bazaar`, `#/x/club`, `#/x/spotlight`. Role rules match the main tabs.
- The app copies are private code and are not in this repository (`.gitignore`): `update.mjs` makes the FLY and Club ones; Spotlight is unzipped into `ecosystems/spotlight` by hand.
- Copies of the latest GitHub `main` live in `ecosystems/fly` and `ecosystems/club` (their commits are in each `.skilido-source` file), and Spotlight from its zip in `ecosystems/spotlight`. The live sites, the repositories and the databases are never changed.
- Frontend only: every world runs on its own sample data in the browser. The only changes to the copies are FLY's no-Supabase mode with a sign-in bridge, the Club's preview data with a placeholder backend address, and four FLY sign-in hints reworded.
- Files: `eco.js` and `eco.css` (the layer), small hooks in `app.js` and `m/m-core.js`, and `ecosystems/` (`update.mjs`, `build.mjs`, `serve.mjs`).

```bash
FLY_REPO=<your fly-vite clone> CLUB_REPO=<your icons-club-web clone> node ecosystems/update.mjs   # copy the latest FLY and Icons Club from GitHub main (git fetch only, originals untouched)
node ecosystems/build.mjs                  # build the copies
PORT=4421 node ecosystems/serve.mjs        # Skilido One 4421, FLY 4422, Club 4423, Spotlight 4424
```
Open http://localhost:4421/staging/quick-signin to sign in as the synthetic family (Neha Sharma, FLY and Club linked). Skilido's normal sign-in screen calls the deployed learn service, which refuses localhost.

## Generated reference design · 23 November 2026

Built on current production source commit `1005fd4`, preserving Learn assessments, teacher-only Ayati and LifeLab stars/deadlines. The Home, Learn, Stories and Ayati interfaces are semantic components. The reference images are not pasted into the site. Newly generated transparent student, kits, educators and a 16-icon atlas are composed within coded backgrounds and layouts. Production assets live in `assets/generated`; prompt specifications are in `assets/generated/PROMPTS.md`.

JavaScript syntax, CSS parsing, and DOM interaction checks passed across 14 routes, including sign-in, search, tasks and registration. Browser visual QA covered desktop Home/Learn/Stories/Ayati, phone Home/Ayati, and tablet Stories. Generated assets loaded, with no horizontal page overflow at the checked phone/tablet widths. Hosting publication requires an authenticated Hostinger session; a GitHub push alone is not proof of a live deployment.
