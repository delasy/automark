const lastTurns = new Map<string, Promise<void>>();

// Runs what shares a scope one after another, whatever became of the run before.
export function inTurn(scope: string, run: () => Promise<void>): Promise<void> {
  const last = lastTurns.get(scope) ?? Promise.resolve();
  const turn = last.then(run, run);
  lastTurns.set(scope, turn);

  return turn;
}
