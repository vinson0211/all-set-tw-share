import { sql } from "drizzle-orm";
import { createDrizzle, sanitizeDatabaseError, syncJobs } from "../../db";

/** 任一來源最近一次同步成功的時間。 */
export async function findLastSyncedAt(db: D1Database) {
  const row = await createDrizzle(db)
    .select({ at: sql<string | null>`max(${syncJobs.lastSuccessAt})` })
    .from(syncJobs)
    .get()
    .catch((error) => {
      throw sanitizeDatabaseError(error);
    });
  return row?.at ?? null;
}
