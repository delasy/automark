import { repositories } from "@huglead/db";
import { oauthServer } from "../constants/oauth-server.constant.js";

const { CLIENT_CLEANUP_BATCHES_PER_RUN, CLIENT_CLEANUP_BATCH_SIZE, UNUSED_CLIENT_RETENTION_MS } =
  oauthServer;

export async function deleteUnusedOauthClients(now: Date = new Date()): Promise<void> {
  const untouchedSince = new Date(now.getTime() - UNUSED_CLIENT_RETENTION_MS);
  let batchesLeft: number = CLIENT_CLEANUP_BATCHES_PER_RUN;
  let deleted: number = CLIENT_CLEANUP_BATCH_SIZE;

  while (deleted === CLIENT_CLEANUP_BATCH_SIZE && batchesLeft > 0) {
    deleted = await repositories.oauthClient.deleteUnused(
      untouchedSince,
      CLIENT_CLEANUP_BATCH_SIZE,
    );
    batchesLeft -= 1;
  }
}
