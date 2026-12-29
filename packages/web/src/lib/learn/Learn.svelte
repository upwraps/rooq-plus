<script lang="ts">
  import { untrack } from 'svelte';
  import { route } from '../route.svelte';
  import LearnHub from './LearnHub.svelte';
  import LessonPlay from './LessonPlay.svelte';
  import Drill from './Drill.svelte';
  import { learn, loadPack, practiceable } from './progress.svelte';
  import { resumes } from './actions';
  import { LADDER } from './drills';
  import { learnTitle } from './title.svelte';
  import type { Lesson, Pack, Step } from './types';
  import PuzzleSolve from '../puzzles/PuzzleSolve.svelte';
  import { deckSource } from '../loop/sources';
  import { parts } from '../pages.svelte';

  let pack = $state.raw<Pack | null>(null);
  let error = $state('');
  $effect(() => { void loadPack().then((p) => (pack = p)).catch(() => (error = 'The lessons did not load. Check the connection and reload the page.')); });

  const go = (sub: string) => route.learn(sub);
  const sub = $derived(route.sub);
  const [head, arg] = $derived([sub.split('/')[0] ?? '', sub.split('/').slice(1).join('/')]);

  /** every lesson in path order, then the endgame school */
  const order = $derived<{ lesson: Lesson; unit: string; where: string }[]>(pack ? [
    ...pack.units.flatMap((u) => u.lessons.map((l, j) => ({ lesson: l, unit: 'Unit ' + u.n + ' · ' + u.title, where: 'Unit ' + u.n + (l.check ? '' : ' · Lesson ' + (j + 1)) }))),
    ...pack.endgames.map((l, j) => ({ lesson: l, unit: 'Endgame school', where: 'Endgame school · ' + (j + 1) })),
  ] : []);
  const at = $derived(head === 'lesson' ? order.findIndex((x) => x.lesson.id === arg) : -1);
  const cur = $derived(at >= 0 ? order[at] : undefined);
  const nxt = $derived.by(() => {
    if (at < 0 || !pack) return undefined;
    const n = order[at + 1];
    // the path's next lesson; the endgame school runs in its own order
    return n && (n.unit === 'Endgame school') === (cur!.unit === 'Endgame school') ? n : undefined;
  });

  /** the lesson each step belongs to, for "From The rook" on practice cards */
  const sourceOf = $derived.by(() => {
    const out: Record<string, string> = {};
    if (pack) for (const l of [...pack.units.flatMap((u) => u.lessons), ...pack.endgames]) for (const s of l.steps) out[s.id] = l.title;
    return out;
  });
  /** due practice cards as one lesson, 12 at a time (play-outs stay in the endgame school; one-click facts never come back) */
  let round = $state(0);
  const reviewLesson = $derived.by((): Lesson | null => {
    if (!pack || head !== 'review') return null;
    void round;
    const all = new Map<string, Step>();
    for (const l of [...pack.units.flatMap((u) => u.lessons), ...pack.endgames]) for (const s of l.steps) all.set(s.id, s);
    // the session is fixed when it starts: answering moves the cards, and the list must not change under you
    const steps = untrack(() => learn.dueIn(pack!)).map((id) => all.get(id)).filter((s): s is Step => !!s && practiceable(s)).slice(0, 12);
    return { id: 'review', title: 'Practice', about: 'Exercises from lessons you have done.', steps };
  });
  const dueNow = $derived(pack ? learn.dueIn(pack).length : 0);

  $effect(() => {
    if (head === 'library') return; // the Library names its own pages
    learnTitle.t = head === 'lesson' && cur ? cur.lesson.title : head === 'review' ? 'Practice' : head === 'deck' ? 'Mistake Deck' : head === 'drill' ? LADDER.find((d) => d.id === arg)?.name ?? 'Learn' : 'Learn';
  });
  const resume = (key: string) => { const r = resumes.get(key); resumes.delete(key); return r; };
</script>

{#if head === 'library'}
  {#if parts.library.c}<parts.library.c sub={arg} />{/if}
{:else if error}
  <div class="lerr" data-testid="learn-error"><section class="panel"><h2>Learn</h2><p>{error}</p></section></div>
{:else if !pack}
  <div class="lerr" aria-busy="true"></div>
{:else}
  {#key sub}
    {#if head === 'lesson' && cur}
      <LessonPlay lesson={cur.lesson} where={cur.where} onback={() => go('')} onnext={nxt ? () => go('lesson/' + nxt.lesson.id) : undefined} nextTitle={nxt?.lesson.title} nextAbout={nxt?.lesson.about} resume={resume(cur.lesson.id)} />
    {:else if head === 'review' && reviewLesson && reviewLesson.steps.length}
      {#key round}
        <LessonPlay lesson={reviewLesson} where="Practice" review {sourceOf} moreDue={dueNow} onmore={() => (round += 1)} onback={() => go('')} resume={resume('review')} />
      {/key}
    {:else if head === 'deck'}
      <PuzzleSolve source={deckSource({ early: arg === 'early', backLabel: 'Back to Learn', back: { label: 'Back to the deck', key: 'deck', mode: 'learn' } })} onback={() => go('')} />
    {:else if head === 'drill' && LADDER.some((d) => d.id === arg)}
      <Drill id={arg} {pack} onback={() => go('')} onnext={(d) => go('drill/' + d)} />
    {:else}
      <LearnHub {pack} {go} />
    {/if}
  {/key}
{/if}

<style>
  .lerr { padding: 22px max(24px, calc((100% - 1600px) / 2)); }
  .lerr .panel { padding: 20px; display: grid; gap: 8px; }
  .lerr h2 { font-size: 19px; font-weight: 700; }
</style>
