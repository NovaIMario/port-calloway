# Port Calloway: notes for Claude

An open-world driving game in the browser (three.js): city, traffic, police, a story. The Roblox version is another repo, `calloway-rbx`. Live: https://novaimario.github.io/port-calloway/

## Commands
| Do | Command |
|---|---|
| run it locally | `python -m http.server 8000` |
| test | `node --test` |

## Where to start reading
- `README.md`, "How it's built".
- `js/director.js` and `js/story/`: the story, missions as data. `js/police.js`, `js/taxi.js`, `js/weather.js`: one system each. `js/render/`: everything you see.

## Going live
Push to `main`: GitHub Actions runs the tests, then publishes the site to GitHub Pages.

## Watch out
- Plain ES modules with no build step. three.js comes from a CDN (`index.html`). They don't load from `file://`: use a local server, and
  reload without the cache (Ctrl+Shift+R) after an edit.
- `test/missions.test.js` plays every mission: run it after changing a mission or any coordinates.
- Open with `?debug` for `window.pc`; wait on the game's own time, not the clock on the wall.
- Things drawn with additive light are added before tone mapping: keep them faint.
- Original: only mechanics of the genre, never names, maps or looks of other games.
- Keep the numbers in `README.md` true: measure again when you change what they describe.
- Never commit keys, passwords or `.env` files.
