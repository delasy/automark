import { disconnectDatabase, prisma } from "@huglead/db/node";

export async function warmDatabase(): Promise<void> {
  await prisma.$queryRaw`SELECT 1`;
}

export async function reconnectDatabase(): Promise<void> {
  await disconnectDatabase();
  await warmDatabase();
}
