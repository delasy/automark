import { queryKeys } from "@huglead/shared/constants";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { invalidateOrganizationsData } from "../../src/lib/organizations-cache";

describe("invalidateOrganizationsData", () => {
  it("marks every cached organization query stale and leaves other queries alone", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.organizations("u1"), []);
    queryClient.setQueryData(["account"], {});

    await invalidateOrganizationsData(queryClient, { cancelRefetch: false });

    expect(queryClient.getQueryState(queryKeys.organizations("u1"))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(["account"])?.isInvalidated).toBe(false);
  });
});
