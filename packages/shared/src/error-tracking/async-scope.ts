import { AsyncLocalStorage } from "node:async_hooks";
import { ErrorScope } from "./scope.js";

export interface AsyncErrorScopes {
  run<T>(callback: (scope: ErrorScope) => T): T;
  current(): ErrorScope | undefined;
}

export function createAsyncErrorScopes(): AsyncErrorScopes {
  const storage = new AsyncLocalStorage<ErrorScope>();

  return {
    run(callback) {
      const scope = new ErrorScope(storage.getStore());

      return storage.run(scope, () => callback(scope));
    },

    current() {
      return storage.getStore();
    },
  };
}
