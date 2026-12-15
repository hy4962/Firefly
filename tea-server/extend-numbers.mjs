// Offline migration. Mount only the existing registration and its read-only backup.
import { readFileSync, writeFileSync } from "node:fs";
import { legacyNamespace, numericNamespace } from "./numbers.mjs";

const file = "/registration.yaml";
const saved = readFileSync("/original.yaml", "utf8");
const config = JSON.parse(saved);
if (config.id !== "firefly_chiba" || config.sender_localpart !== "chiba_station" ||
    ![1, 2].includes(config.namespaces.users.length) || !config.namespaces.users[0].exclusive ||
    config.namespaces.users[0].regex !== "^@chiba_(station|[0-9a-f]{24}):matrix\\.0dm\\.cn$")
  throw Error("Unexpected registration");
const existing = config.namespaces.users[1];
if (existing && existing.exclusive && existing.regex === legacyNamespace)
  existing.regex = numericNamespace;
else if (config.namespaces.users.length === 1)
  config.namespaces.users.push({ exclusive: true, regex: numericNamespace });
else throw Error("Unexpected numeric namespace");
const updated = JSON.stringify(config, null, 2);
const rollback = process.argv[2] === "rollback";
const before = rollback ? updated : saved;
const after = rollback ? saved : updated;
if (readFileSync(file, "utf8") !== before) throw Error("Registration changed");
try {
  writeFileSync(file, after, { flush: true });
  if (readFileSync(file, "utf8") !== after) throw Error("Verification failed");
} catch (err) {
  writeFileSync(file, before, { flush: true });
  throw err;
}
