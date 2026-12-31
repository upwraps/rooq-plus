<script lang="ts">
  import { B } from './base';
  import { brain } from './brain.svelte';
  import { PIECE_SETS } from './settings.svelte';
  import { SOUND_SOURCES } from './sound';
  /** each recordist once, with their recordings */
  const recordists = [...new Set(SOUND_SOURCES.map((s) => s.author))].map((a) => ({ a, items: SOUND_SOURCES.filter((s) => s.author === a) }));
  /** the sets grouped by author (in order of first appearance), so each author is named once */
  const firstAt = (a: string) => PIECE_SETS.findIndex((p) => p.author === a);
  const byAuthor = [...PIECE_SETS].sort((a, b) => firstAt(a.author) - firstAt(b.author));
  const m3 = brain.model.id === 'maia3';
</script>

<div class="page">
  <section class="panel">
    <div class="ph"><h2>Software and data</h2></div>
    <ul>
      <li><div><b>Engine</b> Stockfish 19 by the Stockfish developers, in Nathan Rugg's build for the web, under the GPL-3 licence. Rooq runs it unchanged for reviews, the analysis board and the CPU.
        <span class="links"><a href="{B}engine/stockfish.js-19.0.1-source.tar.gz">Source</a><a href="{B}engine/COPYING.txt" target="_blank" rel="noopener">Licence</a><a href="{B}engine/README.txt" target="_blank" rel="noopener">Build notes</a></span></div>
      </li>
      {#if m3}
        <li><div><b>How the bots choose their moves</b> Maia-3 by the CSSLab at the University of Toronto picks the moves a person of each level would play, and decides when a move is Brilliant. It runs with maia3-js and ONNX Runtime Web, both MIT.
          <span class="links"><a href="https://openreview.net/forum?id=2ltBRzEHyd" target="_blank" rel="noopener">Paper</a><a href="{B}models/NOTICE-maia3.txt" target="_blank" rel="noopener">Licence</a></span></div>
        </li>
      {:else}
        <li><div><b>How the bots choose their moves</b> Maia-2 by the CSSLab at the University of Toronto (MIT) picks the moves a person of each level would play, and decides when a move is Brilliant. It runs with ONNX Runtime Web (MIT).
          <span class="links"><a href="https://arxiv.org/abs/2409.20553" target="_blank" rel="noopener">Paper</a><a href="{B}models/NOTICE-maia2.txt" target="_blank" rel="noopener">Licence</a></span></div>
        </li>
      {/if}
      <li><div><b>Bot openings and think times</b> Lichess rated games, October 2026, CC0. <span class="links"><a href="https://database.lichess.org" target="_blank" rel="noopener">Source</a></span></div></li>
      <li><div><b>Puzzles</b> The Lichess puzzle database, CC0: puzzles from real Lichess games, checked by the Stockfish engine and rated by the people who solved them. Rooq keeps the well-played ones. <span class="links"><a href="https://database.lichess.org/#puzzles" target="_blank" rel="noopener">Source</a></span></div></li>
      <li><div><b>Opening names</b> Lichess chess-openings, CC0. <span class="links"><a href="https://github.com/lichess-org/chess-openings" target="_blank" rel="noopener">Source</a></span></div></li>
      <li><div><b>Library</b> Opening results: Lichess rated games of August, September and October 2026 (the first 2 GB of each month, blitz and slower), CC0. Endgame results checked against the Lichess tablebase (Syzygy). Example puzzles from the Lichess puzzle database, CC0. The famous games are all from before 1950; the moves were checked against Wikipedia. The words are Rooq's own. <span class="links"><a href="https://database.lichess.org" target="_blank" rel="noopener">Games</a><a href="https://tablebase.lichess.ovh" target="_blank" rel="noopener">Tablebase</a></span></div></li>
      <li><div><b>Game import</b> The Chess.com and Lichess public APIs.</div></li>
      <li><div><b>Board from a picture</b> fenshot by Kibitzo (MIT), with ONNX Runtime Web (MIT). <span class="links"><a href="https://github.com/scoriiu/fenshot" target="_blank" rel="noopener">Source</a></span></div></li>
      <li><div><b>Online clocks</b> Lag compensation reconstructed from lichess's scalachess LagTracker (MIT, © lichess.org): the server gives back the lag each move took, from a quota, so steady lag is forgiven and spikes are rationed. <span class="links"><a href="https://github.com/lichess-org/scalachess" target="_blank" rel="noopener">Source</a></span></div></li>
      <li><div><b>When a Mistake Deck card comes back</b> ts-fsrs by Open Spaced Repetition (MIT), the FSRS scheduler. <span class="links"><a href="https://github.com/open-spaced-repetition/ts-fsrs" target="_blank" rel="noopener">Source</a></span></div></li>
      <li><div><b>Site marks</b> The Chess.com pawn comes from Chess.com's brand resources and the Lichess logo from lichess.org, which allows it only to refer to lichess.org. Both appear only on the buttons that bring in games from those sites. <span class="links"><a href="https://www.chess.com/article/view/chess-com-brand-resources" target="_blank" rel="noopener">Chess.com</a><a href="https://github.com/lichess-org/lila/blob/master/COPYING.md" target="_blank" rel="noopener">Lichess</a></span></div></li>
      <li data-testid="credits-sounds"><div><b>Sounds</b> Wood and Crisp are recordings from Freesound, all CC0 (public domain): chess pieces put down on a board by JJTaynos and simone_ds, a piece knocked on a wooden table by Amatsuuu, chess clocks by JJTaynos and o_ciz, a kalimba by foochie_foochie, a handheld bell by IENBA and a ringing bowl by Squidocto. Cut, levelled and faded for Rooq. Classic is made in the browser.
        <span class="links">{#each recordists as r (r.a)}{#each r.items as s, i (s.id)}<a href={s.url} target="_blank" rel="noopener">{r.a}{r.items.length > 1 ? ' ' + (i + 1) : ''}</a>{/each}{/each}<a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener">CC0 1.0</a></span></div>
      </li>
      <li><div><b>Type</b> Instrument Sans by Rodrigo Fuenzalida and JetBrains Mono by JetBrains, SIL Open Font Licence.</div></li>
      <li><div><b>Written for Rooq</b> The rules, the board, the review and coach, the bots' openings and timing, and the rest of the app, under the GPL-3 licence. <span class="links"><a href="https://github.com/PointOfPressure/rooq" target="_blank" rel="noopener">Source</a></span></div></li>
    </ul>
  </section>
  <section class="panel" data-testid="credits-pieces">
    <div class="ph"><h2>Piece sets</h2></div>
    <p class="note">Each set keeps its author's licence. The CC BY-NC-SA sets are used because Rooq is free and non-commercial. Unless named, the files come from the Lichess source, where the sets are collected with their licences. <span class="links"><a href="https://github.com/lichess-org/lila/blob/master/COPYING.md" target="_blank" rel="noopener">Lichess licences</a><a href="{B}pieces/LICENSE.md" target="_blank" rel="noopener">Licence texts</a></span></p>
    <table class="sets">
      <thead><tr><th>Set</th><th>By</th><th>Licence</th></tr></thead>
      <tbody>
        {#each byAuthor as p, i (p.id)}
          <tr>
            <td class="nm"><img src="{B}pieces/{p.id}/wN.svg" alt="" />{p.name}</td>
            {#if i === 0 || byAuthor[i - 1].author !== p.author}<td rowspan={byAuthor.filter((x) => x.author === p.author).length} class="by">{p.author}</td>{/if}
            <td>{p.licence}{#if !p.source.includes('lichess-org/lila')}{p.source.includes('wikimedia') ? ' · Wikimedia Commons' : ' · from the author'}{/if}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>
</div>

<style>
  /* two panels, same height, dividers edge to edge */
  .page { height: 100%; overflow-y: auto; padding: 22px max(24px, calc((100% - 1600px) / 2)) 32px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; align-items: start; align-content: start; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { padding: 14px 16px; border-top: 1px solid var(--hl); color: var(--t1); line-height: 1.55; font-size: 14.5px; }
  li > div { max-width: 72ch; }
  li:first-child { border-top: 0; }
  b { display: block; color: var(--t1); font-weight: 650; margin-bottom: 2px; }
  /* links on their own line under the text, flush with it; plain text colour with an underline, not gold */
  .links { display: flex; gap: 16px; margin-top: 4px; flex-wrap: wrap; }
  a { color: var(--t1); font-weight: 600; text-decoration: underline; text-decoration-color: var(--hl2); text-underline-offset: 3px; }
  a:hover { text-decoration-color: var(--t1); }
  /* an author's sets share one cell */
  .sets td.by { vertical-align: top; border-left: 1px solid var(--hl); border-right: 1px solid var(--hl); }
  .note { padding: 14px 16px; color: var(--t1); line-height: 1.55; font-size: 14.5px; border-bottom: 1px solid var(--hl); }
  .sets { width: 100%; border-collapse: collapse; font-size: 14px; }
  .sets th { text-align: left; font-size: 13.5px; font-weight: 650; padding: 10px 16px 8px; border-bottom: 1px solid var(--hl); }
  .sets { table-layout: auto; }
  .sets td { padding: 6px 16px; border-top: 1px solid var(--hl); }
  .sets td.nm { white-space: nowrap; }
  .sets tbody tr:first-child td { border-top: 0; }
  .nm { display: flex; align-items: center; gap: 10px; font-weight: 600; }
  .nm img { width: 28px; height: 28px; }
</style>
