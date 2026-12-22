"use client";

import type { TeamDto, TeamSuggestionDto } from "@automark/shared/dtos";
import { CreateTeamBodySchema, slugifyTeamName } from "@automark/shared/validators";
import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback, useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { getErrorMessage } from "../lib/api-response";
import { useCreateTeam } from "./useCreateTeam";
import { useSlugAvailability } from "./useSlugAvailability";
import { useUpdateTeam } from "./useUpdateTeam";

interface UseTeamDetailsFormOptions {
  onSaved?: (team: TeamDto) => void;
  suggestion?: TeamSuggestionDto;
  team?: TeamDto;
}

export function useTeamDetailsForm({ onSaved, suggestion, team }: UseTeamDetailsFormOptions = {}) {
  const createTeam = useCreateTeam();
  const updateTeam = useUpdateTeam();
  const slugEdited = useRef(team !== undefined);
  const typed = useRef(team !== undefined);
  const suggestedName = useRef<string | null>(null);

  const form = useForm({
    resolver: zodResolver(CreateTeamBodySchema),
    mode: "onChange",
    defaultValues: { name: team?.name ?? "", slug: team?.slug ?? "" },
  });

  const slug = form.watch("slug");
  const slugStatus = useSlugAvailability({ excludeTeamId: team?.id, slug });

  const handleNameChange = useCallback(
    (value: string) => {
      typed.current = true;
      form.setValue("name", value, { shouldValidate: true });

      if (value === suggestedName.current) {
        return;
      }

      suggestedName.current = null;

      if (!slugEdited.current) {
        form.setValue("slug", slugifyTeamName(value), {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
    },
    [form],
  );

  const handleSlugChange = useCallback(
    (value: string) => {
      slugEdited.current = true;
      typed.current = true;
      form.setValue("slug", value, { shouldDirty: true, shouldValidate: true });
    },
    [form],
  );

  useEffect(() => {
    if (suggestion === undefined || suggestion.name === "" || typed.current) {
      return;
    }

    suggestedName.current = suggestion.name;
    form.setValue("name", suggestion.name, { shouldValidate: true });
    form.setValue("slug", suggestion.slug, { shouldDirty: true, shouldValidate: true });
  }, [form, suggestion]);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const savedTeam =
        team === undefined
          ? await createTeam.mutateAsync(values)
          : await updateTeam.mutateAsync({ teamId: team.id, update: values });

      form.reset({ name: savedTeam.name, slug: savedTeam.slug });
      slugEdited.current = true;

      onSaved?.(savedTeam);
    } catch (err) {
      toast.error(
        getErrorMessage(
          err,
          team === undefined ? "Failed to create team" : "Failed to update team",
        ),
      );
    }
  });

  const isInvalid = !form.formState.isValid;
  const isPending = createTeam.isPending || updateTeam.isPending;
  const isBlocked = isPending || slugStatus.state !== "available";

  return {
    form,
    handleNameChange,
    handleSlugChange,
    isBlocked,
    isInvalid,
    isPending,
    onSubmit,
    slugStatus,
  };
}

export type TeamDetailsFormController = ReturnType<typeof useTeamDetailsForm>;
