/**
 * GET /api/lichess/games?user=NAME&max=N: a user's latest lichess games (ndjson, PGN inside), fetched for the browser.
 * The app asks lichess directly first; lichess answers its games export with 404 to some browsers (headless ones, and
 * any client it does not take for a browser), so on a 404 for a player who exists the app comes here. lichess asks
 * API clients to name themselves: this one does. Nothing is stored; the answer is cached for a minute.
 */
const UA = 'Rooq/1.0 (+https://rooq.sayer.dev)';

export const onRequestGet = async ({ request }: { request: Request }): Promise<Response> => {
  const url = new URL(request.url);
  const user = url.searchParams.get('user') ?? '';
  const max = Math.max(1, Math.min(60, Math.floor(+(url.searchParams.get('max') ?? 40)) || 40));
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(user)) return new Response('Bad username', { status: 400 });
  const to = `https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=${max}&pgnInJson=true&clocks=false&evals=false&opening=false&literate=false`;
  let r: Response;
  try {
    r = await fetch(to, { headers: { Accept: 'application/x-ndjson', 'User-Agent': UA }, cf: { cacheTtl: 60 } } as RequestInit);
  } catch (e) {
    console.error(JSON.stringify({ scope: 'lichess', ev: 'fetch-failed', msg: String((e as Error)?.message ?? e) }));
    return new Response('lichess did not answer', { status: 502 });
  }
  console.log(JSON.stringify({ scope: 'lichess', ev: 'games', status: r.status }));
  if (!r.ok) return new Response('lichess answered ' + r.status, { status: r.status === 404 ? 404 : r.status === 429 ? 429 : 502 });
  return new Response(r.body, { status: 200, headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'public, max-age=60' } });
};
