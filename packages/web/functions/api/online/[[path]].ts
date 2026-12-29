/** /api/online/* goes to the rooq-online Worker (game rooms and the lobby), WebSockets included. */
interface Env { ONLINE: { fetch: (r: Request) => Promise<Response> } }
export const onRequest = ({ request, env }: { request: Request; env: Env }) => env.ONLINE.fetch(request);
