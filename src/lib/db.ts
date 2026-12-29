import { Prisma, PrismaClient } from "@prisma/client";

const globalDb = globalThis as typeof globalThis & { neulbomDb?: PrismaClient };
export const db = globalDb.neulbomDb ?? new PrismaClient({ log: [] });
if (process.env.NODE_ENV !== "production") globalDb.neulbomDb = db;

export async function atomic<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(operation, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      const race = error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2034" || error.code === "P2002");
      if (!race || attempt >= 3) throw error;
      await new Promise(resolve => setTimeout(resolve, 15 * (attempt + 1)));
    }
  }
}
