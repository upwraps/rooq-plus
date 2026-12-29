import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/jetbrains-mono';
import '@rooq/board/board.css';
import './app.css';
import './pieces.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { installLog, logEv } from './lib/log';
import { initSounds } from './lib/sound';
import { route } from './lib/route.svelte';
import { prefetchAll, ready } from './lib/pages.svelte';

installLog();
logEv('start', { path: location.pathname });

// the first page's own code is in before the first render, so nothing pops in after it (the page chunks import the
// shared chunk, never this entry, so waiting here cannot deadlock)
await ready(route.mode, route.sub);
mount(App, { target: document.getElementById('app')! });
// the other pages' code after the sounds, which the first move needs sooner
void initSounds().then(prefetchAll);
