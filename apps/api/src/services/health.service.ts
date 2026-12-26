import { prisma } from "@huglead/db";
import { reportError } from "../lib/error-reporting.js";

export interface ReadinessResult {
  database: boolean;
}

export class HealthService {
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
