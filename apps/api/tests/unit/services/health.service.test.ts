import type { PrismaClient } from "@huglead/db";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockReportError } = await vi.hoisted(async () => {
  const { mockDeep } = await import("vitest-mock-extended");
  return {
    mockReportError: vi.fn(),
    mockPrisma: mockDeep<PrismaClient>(),
  };
});

vi.mock("@huglead/db", () => ({
  prisma: mockPrisma,
}));

vi.mock("../../../src/lib/error-reporting.js", () => ({ reportError: mockReportError }));

const { HealthService } = await import("../../../src/services/health.service.js");

beforeEach(() => {
  mockPrisma.$queryRaw.mockReset();
  mockReportError.mockReset();
});

describe("HealthService.checkReadiness", () => {
  it("returns { database: false } and reports the error to error tracking when the query fails", async () => {
    const err = new Error("connection refused");
    mockPrisma.$queryRaw.mockRejectedValueOnce(err);

    const result = await new HealthService().checkReadiness();

    expect(result).toEqual({ database: false });
    expect(mockReportError).toHaveBeenCalledExactlyOnceWith(err, {
      extra: { probe: "readiness-database" },
    });
  });
});
