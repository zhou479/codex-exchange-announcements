import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { config } from "./config.js";

const destination = resolve(process.argv[2] ?? `./backups/exchange-announcements-${Date.now()}.sqlite`);
mkdirSync(dirname(destination), { recursive: true });

const database = new Database(resolve(config.DATABASE_PATH), { readonly: true, fileMustExist: true });
try {
  await database.backup(destination);
  console.log(`Backup created: ${destination}`);
} finally {
  database.close();
}
