import { engineConstants } from "../constants.js";

export function leadScore(intent: number, fit: number): number {
  const { scoreWeights } = engineConstants;
  const exact = intent * scoreWeights.intent + fit * scoreWeights.fit;

  return Math.floor(Math.round(exact * 10) / 10);
}
