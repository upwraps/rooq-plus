/** URL slugs for Library entries: "Queen's Gambit Declined" -> "queens-gambit-declined" */
export const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
/** players' names the opening data writes without their accents (the data has Maróczy and Kostić, but Opocensky) */
const ACCENTS: [RegExp, string][] = [
  [/\bOpocensky\b/g, 'Opočenský'], [/\bVelimirovic\b/g, 'Velimirović'], [/\bGligoric\b/g, 'Gligorić'], [/\bMatulovic\b/g, 'Matulović'],
  [/\bLjubojevic\b/g, 'Ljubojević'], [/\bSzabo\b/g, 'Szabó'], [/\bBenko\b/g, 'Benkő'], [/\bKrejcik\b/g, 'Krejčík'], [/\bVukovic\b/g, 'Vuković'],
];
/** British spelling and the players' accents for the lichess opening names; ".. d6" in the data is "...d6" */
const BRITISH = new Map<string, string>();
export const british = (s: string) => {
  const hit = BRITISH.get(s);
  if (hit !== undefined) return hit;
  let t = s.replace(/Defense/g, 'Defence').replace(/defense/g, 'defence').replace(/\bCenter\b/g, 'Centre').replace(/\bColor\b/g, 'Colour').replace(/ \.\. /g, ' ...');
  for (const [re, to] of ACCENTS) t = t.replace(re, to);
  BRITISH.set(s, t);
  return t;
};
