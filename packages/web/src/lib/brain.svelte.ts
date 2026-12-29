/** The page's one human-move model (Maia), in a worker, with reactive load state. */
import { Brain, type BrainState } from '@rooq/bots';
import BrainWorker from '@rooq/bots/worker?worker';

class BrainStore {
  readonly brain = new Brain(() => new BrainWorker());
  state = $state<BrainState>('idle');
  progress = $state(0);
  error = $state('');
  constructor() {
    this.brain.subscribe(() => {
      this.state = this.brain.state;
      this.progress = this.brain.progress;
      this.error = this.brain.error;
    });
  }
  get model() { return this.brain.model; }
  load() { return this.brain.load(); }
  predict: Brain['predict'] = (inputs) => this.brain.predict(inputs);
}

export const brain = new BrainStore();
