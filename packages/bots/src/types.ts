import type { ModelId } from './config';

export interface PolicyInput {
  /** position to predict a move for */
  fen: string;
  /** up to 8 earlier positions, oldest first (Maia-3 uses them; Maia-2 ignores them) */
  history: string[];
  /** rating of the side to move */
  selfElo: number;
  /** rating of the opponent */
  oppoElo: number;
}

export interface Policy {
  /** legal moves (UCI, king two squares for castling) with probabilities, most likely first */
  moves: [string, number][];
  /** expected score for the side to move, 0..1, from the model's value head */
  win: number;
}

export interface HumanModel {
  id: ModelId;
  predict(inputs: PolicyInput[]): Promise<Policy[]>;
}

export type Temperament = 'aggressive' | 'solid' | 'trappy' | 'steady';

export interface Style {
  /** policy temperature: 1 = as the model says, higher = looser */
  temperature: number;
  /** chance per move of a slip: a move that leaves material hanging */
  slip: number;
  temperament: Temperament;
}
