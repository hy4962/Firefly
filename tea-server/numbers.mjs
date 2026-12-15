import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

// 10000–10001 reserved. Never reassign the seven retired display aliases.
export const legacyNamespace = "^@0dm(10009|100[1-9][0-9]|10[1-9][0-9]{2}|1[1-9][0-9]{3}|[2-9][0-9]{4}|[1-9][0-9]{5,}):matrix\\.0dm\\.cn$";
export const numericNamespace = legacyNamespace.replace("(", "(0[1-9]|[1-9][0-9]{1,3}|");
const numeric = new RegExp(numericNamespace);
// The owner's native account. Never allocated by reserve(); the appservice
// namespace carries it so the bridge may impersonate it.
export const nativeUser = "@heyuan:matrix.0dm.cn";
export function isManaged(id) {
  return numeric.test(id) || /^@chiba_[0-9a-f]{24}:matrix\.0dm\.cn$/.test(id);
}

function counter(file, minimum) {
  try {
    const n = Number(readFileSync(file, "utf8"));
    if (!Number.isSafeInteger(n) || n < minimum) throw Error("INVALID_COUNTER");
    return n;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return minimum;
  }
}

// One chiba-tea instance. Reserve synchronously before calling Synapse.
export function reserve(file = "/state/next-short-matrix-id") {
  let n = counter(file, 1);
  if (n === 10000) n = counter(join(dirname(file), "next-matrix-id"), 10009);
  if (!Number.isSafeInteger(n + 1) || (n >= 10000 && n < 10009))
    throw Error("INVALID_COUNTER");
  writeFileSync(file + ".tmp", String(n + 1), { mode: 0o600, flush: true });
  renameSync(file + ".tmp", file);
  return "0dm" + String(n).padStart(2, "0");
}
