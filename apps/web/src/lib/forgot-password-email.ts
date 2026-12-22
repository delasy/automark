import { safeSessionGetItem, safeSessionRemoveItem, safeSessionSetItem } from "./storage";
import { storageKeys } from "./storage-keys";

export function stashForgotPasswordEmail(email: string): void {
  if (email.length === 0) {
    return;
  }

  safeSessionSetItem(storageKeys.forgotPasswordEmail, email);
}

export function popForgotPasswordEmail(): string {
  const email = safeSessionGetItem(storageKeys.forgotPasswordEmail) ?? "";
  safeSessionRemoveItem(storageKeys.forgotPasswordEmail);
  return email;
}
