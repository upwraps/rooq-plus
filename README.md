# Rooq

A free chess site: bots that play like people of each level, game reviews with no daily limit, puzzles, lessons, an opening library and online games. No ads and no paid tier.

**Play: https://rooq.sayer.dev**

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

The puzzle packs (75 MB) are not in the repository. `scripts/puzzles/build.py` builds them from the [Lichess puzzle database](https://database.lichess.org/#puzzles). Without them everything else works.

Online games, shared engine results and error reports need your own Cloudflare account: change the database ids in `packages/web/wrangler.toml`.

## Licence

Rooq's own code is under the [GNU GPL, version 3](LICENSE). You can use it, change it and share it. If you share a changed version, share its source under the same licence.

Some files in this repository belong to other people and keep their own licences: the chess engine, the piece sets, the sounds and the site marks. [NOTICE.md](NOTICE.md) lists them. Some piece sets are for non-commercial use only.
