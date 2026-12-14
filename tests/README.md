# Tests

These check the app's own files (the UI in `app/src/main/assets/ui/`) without the real site and without a phone.
They are not part of the APK.

- `unit/` runs `site.js` (the part that reads the site's pages) in jsdom against made-up pages in several layouts:
  `cd tests && npm install && npm run unit`.
- `e2e/` opens the real UI files in Chromium, sized like a phone. A made-up tube site (`e2e/mock.js`: 288 videos,
  12 pages, channels, models, tags, search, comments, a video file that can be seeked) answers every request, and
  `e2e/native-stub.js` stands in for the Android shell (`window.NovaNative`). Each `tN-*.js` checks one area:
  smoke, in-list autoplay, the player page, list pages and pager, search, library and settings, errors, Browse, HLS,
  and the feedback form (`t10-feedback.js`: every way into it, checks before sending, what the shell is given, what the
  person sees when it works or fails, small and short screens).
  `cd tests && npm install && npx playwright install chromium && npm run e2e`
  (screenshots go to `$SHOTS`, by default the system temp folder).

- `mail/` checks the feedback mail and the SMTP client without a phone: `python3 tests/mail/run.py`. It compiles
  `SmtpClient.java` and `FeedbackEmail.java`, builds sample mails (problem, idea, Bengali, awkward input, no banner), checks
  headers, structure, HTML and size, then sends them to a local test server over TLS (wrong password, wrong certificate,
  a server that never answers, ...). It needs a JDK 17+, `openssl` and `pip install aiosmtpd`.

What they cannot tell: whether the real site's markup still looks like the pages the parser was written for. For that
the app has Settings > Help > Page report, which lists what the app found (and did not find) on the pages it opened.
