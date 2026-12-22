import { prisma } from "@automark/db";
import { reportError } from "../lib/error-reporting.js";

export interface ReadinessResult {
  database: boolean;
}

export class HealthService {
  public async check(): Promise<{ database: boolean }> {
    return { database: await this.checkDatabase() };
  }

  public async checkReadiness(): Promise<ReadinessResult> {
    return { database: await this.checkDatabase() };
  }

  private async checkDatabase(): Promise<boolean> {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return true;
    } catch (err) {
      reportError(err, { extra: { probe: "readiness-database" } });
      return false;
    }
  }
}
