import { createHash } from "node:crypto";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { mxc } from "./content.mjs";
import { nativeUser } from "./numbers.mjs";
import {
  Problem,
  register,
  updateProfile,
  readImage,
  upload,
} from "./matrix.mjs";

const hash = (s) => createHash("sha256").update(s).digest("hex");
function ownerEmailMatches(email) {
  if (typeof email !== "string" || !email.trim()) return false;
  try {
    return hash(email.trim().toLowerCase()) ===
      readFileSync("/state/private/owner-email.sha256", "utf8").trim();
  } catch {
    return false;
  }
}
const pending = new Map();
const verified = new Map();
const dir = "/state/waline/";
let profileAvatars;
// A blog comment may render before the reader visits chat or joins a room.
export function isProfileAvatar(uri) {
  if (!mxc(uri)) return false;
  if (!profileAvatars) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    profileAvatars = new Map();
    for (const id of readdirSync(dir)) {
      if (!/^[a-f0-9]{64}$/.test(id)) continue;
      const file = dir + id;
      const { avatar } = JSON.parse(readFileSync(file, "utf8"));
      if (avatar) profileAvatars.set(file, avatar);
    }
  }
  return [...profileAvatars.values()].includes(uri);
}
const avatars = new Set([
  "seccdn.libravatar.org",
  "cdn.libravatar.org",
  "www.gravatar.com",
  "secure.gravatar.com",
  "gravatar.com",
  "cravatar.cn",
  "weavatar.com",
  "q1.qlogo.cn",
  "q2.qlogo.cn",
  "q.qlogo.cn",
  "thirdqq.qlogo.cn",
  "avatars.githubusercontent.com",
  "lh3.googleusercontent.com",
  "waline.0dm.cn",
  "www.0dm.cn",
  "0dm.cn",
]);

async function avatarOf(source, user, previous) {
  if (!source) return {};
  if (mxc(source)) return { avatar: source };
  const url = new URL(source, "https://waline.0dm.cn");
  if (
    url.protocol !== "https:" ||
    url.port ||
    !avatars.has(url.hostname) ||
    url.username ||
    url.password
  )
    return {};
  const res = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw Error("AVATAR_UNAVAILABLE");
  const bytes = await readImage(res.body);
  const digest = hash(bytes);
  if (digest === previous.digest) return { digest, avatar: previous.avatar };
  return { digest, avatar: await upload(bytes, user) };
}

// Only a verified Waline ID can select a binding. Never persist email, token or avatar URL.
async function bind(file, account, onRegister) {
  let old = {};
  try {
    old = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const name = Array.from(
    account.display_name
      .normalize("NFC")
      .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, "")
      .replace(/\s+·\s+/gu, "・")
      .trim(),
  )
    .slice(0, 48)
    .join("");
  if (!name) throw new Problem(400, "INVALID_NAME");
  // The site owner speaks as their native account, never as a hosted guest.
  // An existing hosted ID migrates once; the profile is force-synced after.
  const owner =
    account.objectId === 1 &&
    account.type === "administrator" &&
    ownerEmailMatches(account.email);
  let migrated = false;
  if (owner) {
    if (!old.user) {
      old.user = nativeUser;
      old.name = name;
      writeFileSync(file, JSON.stringify(old), { mode: 0o600, flag: "wx" });
    } else if (old.user !== nativeUser) {
      old.user = nativeUser;
      // Re-upload the avatar so the media belongs to the native account.
      old.refreshAt = 0;
      old.digest = null;
      migrated = true;
    }
  }
  if (!old.user) {
    onRegister();
    old.user = await register(name);
    old.name = name;
    writeFileSync(file, JSON.stringify(old), { mode: 0o600, flag: "wx" });
  }
  const source = typeof account.avatar === "string" ? account.avatar : "";
  const next = { ...old, name };
  if (old.source !== hash(source) || Date.now() > old.refreshAt) {
    try {
      const { avatar, digest } = await avatarOf(source, old.user, old);
      Object.assign(next, {
        avatar,
        digest,
        source: hash(source),
        refreshAt: Date.now() + 3600000,
      });
    } catch {
      // A temporary avatar CDN outage must not prevent sign-in.
      next.source = hash(source);
      next.refreshAt = Date.now() + 60000;
    }
  }
  if (old.name !== name || old.avatar !== next.avatar)
    await updateProfile(old.user, name, next.avatar, old);
  else if (migrated)
    await updateProfile(old.user, name, next.avatar, {
      ...old,
      name: null,
      avatar: null,
    });
  if (migrated || JSON.stringify(old) !== JSON.stringify(next)) {
    writeFileSync(file + ".tmp", JSON.stringify(next), { mode: 0o600 });
    renameSync(file + ".tmp", file);
    if (next.avatar) profileAvatars?.set(file, next.avatar);
    else profileAvatars?.delete(file);
  }
  return { user: old.user, name, avatar: next.avatar, waline: true };
}

export async function authenticate(header, refresh, onRegister) {
  if (!/^Bearer [^\s]{1,4096}$/.test(header))
    throw new Problem(401, "WALINE_EXPIRED");
  const key = hash(header);
  const cached = verified.get(key);
  if (!refresh && cached?.until > Date.now()) return cached.identity;
  const res = await fetch("https://waline.0dm.cn/api/token", {
    headers: { Authorization: header },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok && ![401, 403].includes(res.status))
    throw new Problem(503, "WALINE_OFFLINE");
  const { errno, data } = res.ok ? await res.json() : {};
  if (errno && ![401, 403].includes(errno))
    throw new Problem(503, "WALINE_OFFLINE");
  if (
    !Number.isSafeInteger(data?.objectId) ||
    data.objectId < 1 ||
    typeof data.display_name !== "string"
  ) {
    verified.delete(key);
    throw new Problem(401, "WALINE_EXPIRED");
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = dir + hash(String(data.objectId));
  if (!pending.has(file))
    pending.set(
      file,
      bind(file, data, onRegister).finally(() => pending.delete(file)),
    );
  const identity = await pending.get(file);
  if (verified.size >= 512) verified.delete(verified.keys().next().value);
  verified.set(key, { identity, until: Date.now() + 60000 });
  return identity;
}
