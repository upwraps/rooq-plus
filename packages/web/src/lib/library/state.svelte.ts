/** the Library's search words, set from the search in the top bar ("See all in the library" opens the results with them) */
export const libFind = $state({ q: '' });

/**
 * What the Library remembers on this device: entries opened (a tick in the lists), the last ones opened (the Library
 * home), and saved ones. Keys are "section/id".
 */
const KEY = 'rooq.library.v1';
interface Memo { seen: string[]; recent: string[]; saved: string[] }
function read(): Memo {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (v && Array.isArray(v.seen)) return { seen: v.seen, recent: v.recent ?? [], saved: v.saved ?? [] }; } catch { /* none */ }
  return { seen: [], recent: [], saved: [] };
}
export const libMemo = $state<Memo>(read());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(libMemo)); } catch { /* full */ } };
export function libVisit(key: string) {
  if (!libMemo.seen.includes(key)) libMemo.seen.push(key);
  libMemo.recent = [key, ...libMemo.recent.filter((k) => k !== key)].slice(0, 8);
  save();
}
export function libToggleSave(key: string) {
  libMemo.saved = libMemo.saved.includes(key) ? libMemo.saved.filter((k) => k !== key) : [key, ...libMemo.saved];
  save();
}
