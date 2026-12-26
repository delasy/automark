"use client";

import { routes, time } from "@huglead/shared/constants";
import { UpdateProfileNameBodySchema } from "@huglead/shared/validators";
import { checkWithSchema, useAutosave } from "../../hooks/useAutosave";
import { ApiError, getErrorMessage } from "../../lib/api-response";
import { reportError } from "../../lib/error-reporting";
import { PROFILE_NAME_SAVE_FAILED, saveProfileName } from "../../lib/profile-name";
import { AutosaveTextField } from "../forms/AutosaveTextField";

const ACCOUNT_PAGE = { href: routes.account, name: "Account settings" };

interface DisplayNameFormProps {
  initialName: string;
}

export function DisplayNameForm({ initialName }: Readonly<DisplayNameFormProps>) {
  const autosave = useAutosave<string>({
    failureText: (err) => {
      if (!(err instanceof ApiError)) {
        reportError(err);
      }

      return getErrorMessage(err, PROFILE_NAME_SAVE_FAILED);
    },
    page: ACCOUNT_PAGE,
    save: saveProfileName,
    savedValue: initialName,
    scope: "display-name",
    validate: (draft) => checkWithSchema(UpdateProfileNameBodySchema.shape.name, draft),
    waitMs: time.ONE_SECOND,
  });

  return <AutosaveTextField autoComplete="name" autosave={autosave} label="Display name" />;
}
