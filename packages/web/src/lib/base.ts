/**
 * Where the site lives: '/' normally, '/rooq-plus/' when it is built to run under a sub-path (BASE=/rooq-plus/ npm run build).
 * Every root-relative URL in the app goes through B, so the same code works at the root or under a folder.
 */
export const B: string = import.meta.env.BASE_URL;
/** the path inside the app, starting with '/', whatever folder the site is under */
export function appPath(path = location.pathname): string {
  return path.startsWith(B) ? '/' + path.slice(B.length) : B === '/' || path + '/' !== B ? path : '/';
}
