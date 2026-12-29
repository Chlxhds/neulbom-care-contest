import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";

const entry = process.argv[2];
if (!["prisma/seed.ts", "scripts/retention.ts", "scripts/alimtalk.ts", "scripts/kakao-self.ts"].includes(entry)) throw new Error("Invalid script");
const jiti = createJiti(import.meta.url, {
  fsCache: false,
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
});
await jiti.import("../" + entry);

