import { httpStatus } from "@huglead/shared/constants";

export const INVITE_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  [httpStatus.BAD_GATEWAY]: "The invite email couldn't be sent. Try again in a few minutes.",
  [httpStatus.CONFLICT]: "That email already belongs to an organization member",
  [httpStatus.FORBIDDEN]: "You don't have permission to manage members",
  [httpStatus.TOO_MANY_REQUESTS]: "Wait a minute before resending this invite",
};

export const MEMBER_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  [httpStatus.FORBIDDEN]: "You don't have permission to do that",
};
