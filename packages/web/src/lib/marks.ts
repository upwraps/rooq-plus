/**
 * Bot marks: one simple geometric glyph per bot, drawn in the 24 grid with the icon stroke.
 * The colour comes from the bot's group, so a group reads as a family and every bot is still its own shape.
 */
export type Group = 'beginner' | 'intermediate' | 'club' | 'advanced' | 'master' | 'engine';

export const GROUPS: { id: Group; name: string; from: number; to: number }[] = [
  { id: 'beginner', name: 'Beginner', from: 0, to: 799 },
  { id: 'intermediate', name: 'Intermediate', from: 800, to: 1199 },
  { id: 'club', name: 'Club', from: 1200, to: 1599 },
  { id: 'advanced', name: 'Advanced', from: 1600, to: 1999 },
  { id: 'master', name: 'Master', from: 2000, to: 9999 },
];

export const groupOf = (band: number): Group => GROUPS.find((g) => band >= g.from && band <= g.to)?.id ?? 'master';

/** glyph colour and tile colour per group: stone, bronze, sand, wine, cream; the engine is near black */
export const GROUP_INK: Record<Group, { ink: string; tile: string }> = {
  beginner: { ink: '#c9bfb0', tile: '#2a2622' },
  intermediate: { ink: '#d49a62', tile: '#2e231a' },
  club: { ink: '#d8c08a', tile: '#2c271b' },
  advanced: { ink: '#d9727f', tile: '#2f1c20' },
  master: { ink: '#efe3ce', tile: '#3a332a' },
  engine: { ink: '#efe3ce', tile: '#141210' },
};

export const MARKS: Record<string, string> = {
  nell: '<circle cx="12" cy="12" r="3"/>',
  otto: '<circle cx="8.5" cy="12" r="3"/><circle cx="15.5" cy="12" r="3"/>',
  ruth: '<path d="M6 15.5h12"/><circle cx="12" cy="9" r="2"/>',
  wes: '<path d="M5 14.5l3.5-5 3.5 5 3.5-5 3.5 5"/>',
  ivy: '<path d="M6 18C6 10.5 10.5 6 18 6c0 7.5-4.5 12-12 12z"/><path d="M6 18l7-7"/>',
  sam: '<rect x="7" y="7" width="10" height="10" rx="1.5"/>',
  mara: '<path d="M15.5 5.6a7 7 0 1 0 0 12.8 5.6 5.6 0 0 1 0-12.8z"/>',
  theo: '<path d="M12 6l6.5 11.5h-13z"/>',
  june: '<path d="M12 4.8l7.2 7.2-7.2 7.2-7.2-7.2z"/><circle cx="12" cy="12" r="1.2"/>',
  hugo: '<path d="M13.5 4.5 7.5 13h4.5l-1.5 6.5 6-8.5H12z"/>',
  lena: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3.2"/>',
  felix: '<circle cx="12" cy="12" r="7"/><path d="M12 8.5v7M8.5 12h7"/>',
  rosa: '<circle cx="12" cy="8" r="2.6"/><circle cx="16" cy="12" r="2.6"/><circle cx="12" cy="16" r="2.6"/><circle cx="8" cy="12" r="2.6"/>',
  abe: '<path d="M6.5 17.5l11-11"/><path d="M9.5 6.5h8v8"/>',
  kit: '<path d="M12 4.5l6.5 3.75v7.5L12 19.5l-6.5-3.75v-7.5z"/>',
  vera: '<path d="M12 4.5c.8 4.6 2.9 6.7 7.5 7.5-4.6.8-6.7 2.9-7.5 7.5-.8-4.6-2.9-6.7-7.5-7.5 4.6-.8 6.7-2.9 7.5-7.5z"/>',
  omar: '<path d="M6.5 16.5 12 11l5.5 5.5"/><path d="M6.5 11 12 5.5 17.5 11"/>',
  iris: '<path d="M4.5 12s3-5 7.5-5 7.5 5 7.5 5-3 5-7.5 5-7.5-5-7.5-5z"/><circle cx="12" cy="12" r="2"/>',
  max: '<path d="M5.5 17.5h13"/><path d="M5.5 14.5 5 7.5l4 3.5 3-5 3 5 4-3.5-.5 7z"/>',
  cpu: '<rect x="7" y="7" width="10" height="10" rx="2"/><rect x="10" y="10" width="4" height="4" rx=".6"/><path d="M10 4.5V7M14 4.5V7M10 17v2.5M14 17v2.5M4.5 10H7M4.5 14H7M17 10h2.5M17 14h2.5"/>',
};

/** the default person: head and shoulders */
export const PERSON = '<circle cx="12" cy="9.5" r="3.4"/><path d="M5.8 19.5c.9-3.4 3.3-5.2 6.2-5.2s5.3 1.8 6.2 5.2"/>';
