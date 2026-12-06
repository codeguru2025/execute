# Execute Group site: journal

Decisions, bugs and lessons, newest last. Each bug: what happened, cause, fix, lesson.

## 6 December 2026: contact form security (from the Chibikhulu security audit)

### Bug: every lead could be read by anyone
- What happened: `GET /api/contacts` returned every contact message (name, email, company, division, message) to
  anyone on the internet, with no sign in. The site is live on DigitalOcean App Platform.
- Cause: the starter template shipped a "list all contacts" route next to the form. The site has no sign in at all,
  and nothing on the site ever called the route, so it was only ever a leak.
- Fix: the route is removed (server/routes.ts). The form still saves leads to the database. `getContacts` stays in
  storage.ts for a future admin page, which must have its own sign in.
- Lesson: a "read everything" route on a site with no sign in is a data breach. Check starter templates for them.

### Decision: limit and person check on the form
- Rate limit (server/routes.ts): 10 messages per hour per visitor address, 200 per hour in all. The address comes from
  `do-connecting-ip`, which DigitalOcean's edge sets itself, so a visitor cannot fake it to dodge the limit; the
  first `X-Forwarded-For` entry (which can be faked) is only a fallback for other hosts. Same order as falakhe.
- Cloudflare Turnstile (server/turnstile.ts, client/src/components/ui/turnstile.tsx, the contact page): switches on
  by itself only when both `VITE_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are set. Until then the form works
  exactly as before. The Send button waits until the check passes; a token works once, so the widget resets after
  every send. If Cloudflare cannot be reached the message is let through (the rate limit still applies).
- The site key is public and is built into the page, so the Dockerfile passes it to `vite build` and also into the
  running image, so the server checks tokens exactly when the page shows the check.

### Checks (6 December)
- Types (`npm run check`) and the production build (`npm run build`) clean.
- 10 server checks against the real routes.ts on Express, with the database write replaced by a list in memory:
  keys off (save, refuse a bad form, no lead data from /api/contacts, 11th message refused, a faked
  X-Forwarded-For does not dodge the limit, another address still served), keys on with Cloudflare's always pass and
  always fail test keys (no token refused, accepted token saved, rejected token refused with a plain message). The
  log showed Cloudflare really answered (no "letting the request through").
- 34 browser checks in the installed Chrome at computer (1280) and phone (390) size, screenshots looked at: keys on
  22 (box drawn, button waits then opens, message sent, token reaches the server, Send another gives a fresh check
  and the button waits again, no page errors), keys off 12 (no box, button ready, message sent, no token sent).
- Not checked here: the Docker image build (no Docker on this computer). Prove it with the first App Platform build.
- Lesson from the tests: Turnstile draws its frame inside a closed shadow root, so a test cannot find the iframe.
  Measure the box and check `window.turnstile` instead. The first test said the box was missing while the
  screenshots plainly showed it working: the test was wrong, not the site.

### Found, not changed (for a later decision)
- `server/db.ts` stops the server at start when `DATABASE_URL` is not set, so the in memory storage in storage.ts
  can never run. Harmless in production (the database is set), but local work needs a database.
- `netlify.toml` builds only the web page, with no server. If the site were ever served from Netlify, the contact
  form would post to a page that cannot save it. App Platform (app.yaml) is the working host.
- The main browser bundle is about 600 kB (184 kB compressed). Splitting it would make the first visit faster on
  phones.

### 6 December, later: rebased before push
- Rebased onto main (the search engine changes and the automatic checks). Type check and build clean again; server
  checks 2 of 2 with the always pass test key; browser keys on run 7 times: 6 runs 22 of 22, one run 21 of 22.
  That run's output was cut to its last line, so which check missed is not known; it did not come back in the next
  6 runs. Most likely the "button is shut at first look" check, which races Cloudflare's test key (it can answer
  in a moment). Watch for it; if it returns, make that check wait on a blocked Cloudflare script instead of a race.
- Lesson: stopping a background `npx tsx` server stops only the wrapper; the node server underneath kept the port.
  The next run then talked to the old server. Stop test servers by their port, and check the port is free.
