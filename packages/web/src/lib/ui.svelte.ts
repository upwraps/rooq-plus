/** Shell state: the sidebar rail (remembered) and focus mode. */
const KEY = 'rooq.ui.v1';

class Ui {
  rail = $state(false);
  focus = $state(false);
  /** focus mode with the game panel hidden: the board and clocks only */
  bare = $state(false);
  constructor() {
    try { this.rail = !!JSON.parse(localStorage.getItem(KEY) ?? '{}').rail; } catch { /* ignore */ }
  }
  toggleRail() {
    this.rail = !this.rail;
    try { localStorage.setItem(KEY, JSON.stringify({ rail: this.rail })); } catch { /* ignore */ }
  }
  enterFocus() { this.focus = true; }
  /** hide or bring back the game panel (H); hiding it enters focus mode */
  togglePanel() {
    if (this.bare) { this.bare = false; return; }
    this.focus = true;
    this.bare = true;
  }
  exitFocus() {
    this.focus = false;
    this.bare = false;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }
  async fullscreen() {
    this.focus = true;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { /* not allowed */ }
  }
}

export const ui = new Ui();
