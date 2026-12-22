import { queryKeys } from "@automark/shared/constants";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { invalidateTeamsData } from "../../src/lib/teams-cache";

describe("invalidateTeamsData", () => {
  it("marks every cached team query stale and leaves other queries alone", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.teams("u1"), []);
    queryClient.setQueryData(["account"], {});

    await invalidateTeamsData(queryClient, { cancelRefetch: false });

    expect(queryClient.getQueryState(queryKeys.teams("u1"))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(["account"])?.isInvalidated).toBe(false);
  });
});
