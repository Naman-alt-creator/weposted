import { getDb } from "./index";

await getDb();
console.log("[db] up to date");
process.exit(0);
