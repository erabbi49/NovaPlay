# NovaReel

A Netflix-style Android app for https://www.freepornvideos.xxx/. A small native shell (WebView, downloads,
picture-in-picture, background play, ad blocking) hosts the whole UI, which is plain HTML/CSS/JS. The app reads the
site's own pages, so everything the site has is in the app: Latest / Popular / Top rated, tags, models, channels,
networks, search, numbered pages, sort links, comments, related videos.

- Videos play inside every list (Home, tag, model, channel, search, related): muted, one at a time, the one in view.
  A small play icon on each card starts it in place (the icon hides while it plays), a draggable seek bar and
  mute / pause sit on the card. Pressing the card opens the player and keeps it playing.
- The player page keeps the video on top and the related videos endless below it; the player's controls are small
  borderless icons that do not cover the picture.
- Search suggests models and channels first, then tags, while you type, and opens that page directly.
- Lists show page numbers (1 2 3 ... last, "Go to page...") like the site, or load endlessly (Settings > Lists).
- My List, Following (models / channels / tags), History with resume, Downloads (in-app, play offline).
- Built-in ad and tracker blocking by host list. No VPN is included; if the site is blocked by your network, use
  Private DNS or a VPN app of your own.
- The 18+ confirmation appears on first launch.

## Feedback (only in a build that has the mail login)
Settings > Help > Send feedback is a short form: what it is about (problem, idea, other), the message, an optional
contact, and whether to send technical details. The app sends it in the background; the person only sees "sent" or
"could not send". The page report and the "NovaReel had a problem" notice have a Send feedback button too.
- `SmtpClient.java` is a small SMTP client (TLS on port 465, the server's certificate and name are checked),
  `FeedbackEmail.java` builds a mobile-friendly HTML mail with a plain-text copy, `FeedbackMail.java` is the Android part
  (at most 12 a day and one every 20 seconds; phone, Android, screen and network are added), and `assets/mail/banner.png`
  is the picture at the top of the mail.
- The mail login is not in this repository. `app/build.gradle` reads `NR_FB_USER`, `NR_FB_TO` and `NR_FB_PASSWORD` from
  the environment of the build and writes them into `BuildConfig`. Without them (the workflow in this repository) the
  app has no feedback form at all: every way into it is hidden.
- The password can be read out of an APK that has it, so such an APK stays private. If one gets out, revoke the app
  password.
- `python3 tests/mail/run.py` checks the mail and the SMTP part without a phone (see `tests/README.md`).

## Get the APK (GitHub, no PC tools needed)
Every push to the `novareel` branch builds and publishes an APK: open **Releases**, take the newest
**NovaReel build N** and install the `.apk`. Builds are signed with one fixed key, so new builds install over old ones.
Or open the **Actions** tab, pick **Build APK** and press **Run workflow**.

## Build locally
Open this folder in Android Studio and run Build > Build APK(s), or run `gradle assembleRelease`
(JDK 17, Android SDK 34, Gradle 8.9). There are no libraries to download.

## Where things are
- `app/src/main/assets/ui/` the whole UI: `index.html`, `style.css`, and `core.js` (saved data, bridge, navigation),
  `site.js` (reads the site's pages), `cards.js` (cards, lists, pager), `player.js` (in-list autoplay and the player),
  `watch.js` (player page), `pages.js` (Home, Browse, entity pages, Library, Settings), `search.js`, `feedback.js`, `app.js`
- `app/src/main/assets/hosts.txt` ad and tracker hosts, derived from EasyList, EasyPrivacy and uBlock Origin lists
- `app/src/main/java/app/novaplay/modern/` the native shell (the package keeps the name of the app this one grew from)
- `tests/` checks that run without the site or a phone (see `tests/README.md`)

## Notes
- The app's pages are served by the shell from `https://www.freepornvideos.xxx/__nova/` (never from the network), so
  the page's requests to the site are same-origin: they carry the site's cookies and Referer and need no CORS
  permission. A request for anything else under the site's host goes to the network as usual.
- `site.js` does not rely on fixed markup. Cards, pagers, entity lists, the watch page's video addresses (including the
  site's obfuscated `function/0/` addresses), related videos and comments are found by structure and by the site's
  usual class names, with several fallbacks. Settings > Help > Page report lists what the app found on the pages it
  opened (counts, pager style, video sources, anything missing), which is what to send when something does not show.
- The site's video servers may hand a file only to requests that look like they come from the site's pages.
  `MediaProxy.java` repeats such a request natively with the site's Referer and cookies; `LocalMediaServer.java` is a
  small HTTP server on 127.0.0.1 that gives the result to the player (Range requests included, so seeking works).
  If a video turns out to be the site's short placeholder clip the player says so and offers "Find the video" (loads
  the site's page out of sight and watches for the address its own player uses) or "Open on the site".
- If the site shows a browser check (Cloudflare) the app says so and "Open the site" shows the real site in a window of
  its own; when it is closed the page reloads. The site's cookies are shared with the app.
- Downloads use Android's download manager into the app's own folder (`Android/data/app.novareel.player/files/Movies`);
  `LocalFile.java` serves a finished download to the player like a web server would, and only from that folder.
- If the app stops unexpectedly, `CrashLog.java` writes down what happened; the next start shows it in a sheet with
  Copy / Share / Delete, and Settings > Help keeps the last one. If the page's own process dies, the page is built
  again instead of closing the app. Settings > Help > Video log shows what the video connection did.
- `LocalMediaServer.java` threads follow one rule: a thread that does not read a stream never closes it (the
  platform's HTTP client throws unchecked exceptions when that happens). The watcher thread only cuts the connection
  (`MediaProxy.Reply.abort()`); the thread that serves the connection releases the stream.
- The saved data (My List, history, settings) lives in the page's local storage for the site's origin. The real site,
  when opened in its own window, shares that origin.
