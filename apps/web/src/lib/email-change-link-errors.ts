export const EMAIL_CHANGE_LINK_INVALID_MESSAGE =
  "This email link isn't valid or was already used. Start the email change again in account settings.";

export const emailChangeLinkErrorMessages: Readonly<Record<string, string>> = {
  INVALID_TOKEN: EMAIL_CHANGE_LINK_INVALID_MESSAGE,
  INVALID_USER: "This email link is for another account. Log out, then open it again.",
  TOKEN_EXPIRED: "This email link has expired. Start the email change again in account settings.",
  USER_NOT_FOUND: "This email link was already used.",
};
