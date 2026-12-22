import { safeSessionGetItem, safeSessionSetItem } from "./storage";
import { storageKeys } from "./storage-keys";

const CHUNK_LOAD_ERROR_NAME = "ChunkLoadError";

const TYPE_ERROR_NAME = "TypeError";

const NOT_A_FUNCTION_MESSAGE = "is not a function";

const RELOADED = "true";

function isStaleBuildError(error: Error): boolean {
  return (
    error.name === CHUNK_LOAD_ERROR_NAME ||
    (error.name === TYPE_ERROR_NAME && error.message.includes(NOT_A_FUNCTION_MESSAGE))
  );
}

export function claimStaleBuildReload(error: Error): boolean {
  if (!isStaleBuildError(error) || safeSessionGetItem(storageKeys.staleBuildReloaded) !== null) {
    return false;
  }

  safeSessionSetItem(storageKeys.staleBuildReloaded, RELOADED);

  return safeSessionGetItem(storageKeys.staleBuildReloaded) === RELOADED;
}
