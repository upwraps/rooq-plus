# Rooq

> This is a modified copy of [PointOfPressure/rooq](https://github.com/PointOfPressure/rooq), under the same GPL-3.0 licence. Changes from the original are listed under [Changes in this copy](#changes-in-this-copy).

A free chess site: bots that play like people of each level, game reviews with no daily limit, puzzles, lessons, an opening library and online games. No ads and no paid tier.

**Play: **

## What's in here

| Folder | What it is |
| --- | --- |
| `packages/rules` | Chess rules, notation and time controls |
| `packages/board` | The board: drawing, dragging, arrows, premoves |
| `packages/engine-host` | Runs Stockfish in a worker |
| `packages/review` | Move labels, accuracy and the coach's sentences |
| `packages/bots` | The bots: which move to play and how long to think |
| `packages/online` | The online game server (a Cloudflare Worker with Durable Objects) |
| `packages/web` | The site (Svelte), and its small server functions |
| `content` | Lessons and the opening library |
| `scripts` | How the data was made: puzzles, bot openings, lessons, sounds |

## Run it

You need Node 22 or newer.

```
npm install
bash scripts/bots/fetch-models.sh   # the bots' models, about 50 MB
npm run dev
```

`npm test` runs the tests and `npm run build` makes the site in `packages/web/dist`.

Other checks, all of which CI runs on Linux and Windows:

```
npm run check          # TypeScript
npm run check:svelte   # svelte-check, warnings fail it
npm run e2e            # Playwright: browser tests, including an axe accessibility scan
npm run test:slow      # the long move-generation tests
```

Before the first `npm run e2e`, install the browsers with `npx playwright install`. Tests that need data not in the repository (the puzzle packs, the bot models) skip themselves when it is missing.

The puzzle packs (75 MB) are not in the repository. `scripts/puzzles/build.py` builds them from the [Lichess puzzle database](https://database.lichess.org/#puzzles). Without them everything else works.

Online games, shared engine results and error reports need your own Cloudflare account: change the database ids in `packages/web/wrangler.toml`.

## Licence

Rooq's own code is under the [GNU GPL, version 3](LICENSE). You can use it, change it and share it. If you share a changed version, share its source under the same licence.

Some files in this repository belong to other people and keep their own licences: the chess engine, the piece sets, the sounds and the site marks. [NOTICE.md](NOTICE.md) lists them. Some piece sets are for non-commercial use only.

## Changes in this copy

- **Builds on Windows and macOS.** `play.svelte.ts` and `Play.svelte` (and `today.svelte.ts` and `Today.svelte`) only differed in case, so on file systems that ignore case `./play.svelte` resolved to the wrong file and the build failed. The state modules are now `play-state.svelte.ts` and `today-state.svelte.ts`, and a test fails if a clash like that comes back.
- **Scripts work in any shell.** `npm run e2e` and `npm run test:slow` no longer set environment variables in POSIX syntax, so they also run from cmd.exe and PowerShell.
- **e2e runs on a fresh clone.** One spec read a file that was never committed and crashed the whole run; it and the tests that need the puzzle packs or bot models now skip without them. A test that measured the board while it was still growing now waits for it.
- **Runs under a sub-path.** Build with `BASE=/some-folder/` (for example `BASE=/rooq-plus/ npm run build`) and the whole site, its router, workers, models and server routes, works from that folder. Every root-relative URL goes through `packages/web/src/lib/base.ts`. Without `BASE` it builds for the root as before. The online server can sit behind a proxy instead of a service binding: set the Worker secret `PROXY_KEY` and send it as `x-proxy-key` with the player's address in `x-client-ip`.
- **Hosted copy:** https://upwraps.pages.dev/rooq-plus/
- **CI.** GitHub Actions runs the type checks, svelte-check, unit tests and build on Ubuntu and Windows.
- **Download PGN.** The board's *PGN and FEN* menu can save the game as a `.pgn` file named after the players and date. Settings → *Your games* can save every played game in one PGN file.
- **Accessibility.** An axe scan of the main pages (WCAG 2.1 A and AA) is part of the e2e tests. It found three problems, now fixed: screen-reader names that did not match the visible text on next-move rows and lesson tiles, and a chart placeholder with a label but no role.
