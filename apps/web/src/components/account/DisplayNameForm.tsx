"use client";

import { UpdateProfileNameBodySchema } from "@automark/shared/validators";
import { checkWithSchema, useAutosave } from "../../hooks/useAutosave";
import { ApiError, getErrorMessage } from "../../lib/api-response";
import { reportError } from "../../lib/error-reporting";
import { PROFILE_NAME_SAVE_FAILED, saveProfileName } from "../../lib/profile-name";
import { AutosaveTextField } from "../forms/AutosaveTextField";

interface DisplayNameFormProps {
  initialName: string;
}

export function DisplayNameForm({ initialName }: Readonly<DisplayNameFormProps>) {
  const autosave = useAutosave<string>({
    kind: "text",
    onError: (err) => {
      if (!(err instanceof ApiError)) {
        reportError(err);
      }

      return getErrorMessage(err, PROFILE_NAME_SAVE_FAILED);
    },
    save: saveProfileName,
    savedValue: initialName,
    validate: (draft) => checkWithSchema(UpdateProfileNameBodySchema.shape.name, draft),
  });

  return <AutosaveTextField autoComplete="name" autosave={autosave} label="Display name" />;
}
