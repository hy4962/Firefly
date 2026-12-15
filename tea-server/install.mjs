import { numericNamespace } from "./numbers.mjs";
// One-shot Docker job. Mount Synapse's data directory here only, never in the web service.
import {
  readFileSync,
  writeFileSync,
  renameSync,
  statSync,
  chownSync,
  chmodSync,
  existsSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
const config = "/data/homeserver.yaml";
const backup = config + ".before-chiba";
const path = "/data/chiba-as.yaml";
const original = readFileSync(config, "utf8");
const { uid, gid, mode } = statSync(config);
function create(file, value, permissions = 0o600) {
  writeFileSync(file, value, { flag: "wx", mode: permissions });
  chownSync(file, uid, gid);
  chmodSync(file, permissions & 0o777);
}
const update =
  "\n# Firefly Chiba Tea\napp_service_config_files:\n  - " + path + "\n";
if (process.argv[2] === "rollback") {
  const saved = readFileSync(backup, "utf8");
  if (original !== saved + update) throw Error("Other config edits detected");
  create(config + ".restore", saved, mode);
  renameSync(config + ".restore", config);
} else {
  if (
    !/^server_name:\s*['"]?matrix\.0dm\.cn['"]?\s*(?:#.*)?$/m.test(original) ||
    /^['"]?app_service_config_files['"]?\s*:|^\.\.\./m.test(original) ||
    existsSync(backup) ||
    existsSync(path)
  )
    throw Error("Review current config before installing");
  const token = () => randomBytes(48).toString("hex");
  const registration = {
    id: "firefly_chiba",
    url: null,
    as_token: token(),
    hs_token: token(),
    sender_localpart: "chiba_station",
    rate_limited: true,
    namespaces: {
      users: [
        { exclusive: true, regex: numericNamespace },
        {
          exclusive: true,
          regex: "^@chiba_(station|[0-9a-f]{24}):matrix\\.0dm\\.cn$",
        },
      ],
      aliases: [{ exclusive: true, regex: "^#chiba:matrix\\.0dm\\.cn$" }],
      rooms: [],
    },
  };
  create(backup, original);
  create(path, JSON.stringify(registration, null, 2));
  create(config + ".new", original + update, mode);
  renameSync(config + ".new", config);
}
