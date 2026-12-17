import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

// Never expose git's argv or stderr: the supplied URL may contain credentials.
function git(args, env = {}, operation = "git") {
	try {
		return execFileSync("git", ["-c", "credential.helper=", ...args], {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "pipe"],
			env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...env },
			maxBuffer: 8 * 1024 * 1024,
		}).trim();
	} catch (error) {
		throw new Error(operation + " failed (exit " + (error.status ?? "unknown") + ")");
	}
}

function cacheIdentity(url, ref) {
	let identity = url;
	try {
		const parsed = new URL(url);
		parsed.username = "";
		parsed.password = "";
		parsed.search = "";
		parsed.hash = "";
		identity = parsed.href;
	} catch {
		// Also allow local/SSH Git sources without persisting their URLs.
	}
	return createHash("sha256").update(JSON.stringify([identity, ref])).digest("hex");
}

// The cache is a bare object database, not an editable working tree. Each build
// checks out a fresh snapshot, so removed files cannot survive from older builds.
export function syncRemoteContent({ url, ref, cacheRoot, dest, log = console.log }) {
	if (ref.startsWith("-")) throw new Error("Invalid content ref");
	git(["check-ref-format", "--allow-onelevel", ref], {}, "ref validation");
	const cache = path.join(cacheRoot, cacheIdentity(url, ref));
	const targetRef = "refs/firefly/content";
	mkdirSync(cache, { recursive: true, mode: 0o700 });
	if (!existsSync(path.join(cache, "HEAD"))) {
		git(["init", "--bare", "--quiet", cache], {}, "cache initialization");
	}
	let previous = "";
	try {
		previous = git(["-C", cache, "rev-parse", "--verify", targetRef + "^{commit}"]);
	} catch { /* first fetch */ }
	const started = Date.now();
	// URL is used only for this invocation; no remote config or FETCH_HEAD is saved.
	// Always contact upstream. A failed fetch must fail the build, never publish stale data.
	git(["-C", cache, "fetch", "--quiet", "--no-tags", "--no-write-fetch-head",
		"--depth=1", "--force", "--", url, "+" + ref + ":" + targetRef], {}, "content fetch");
	const commit = git(["-C", cache, "rev-parse", "--verify", targetRef + "^{commit}"]);
	log("Git cache=" + (previous ? "warm" : "cold") + "; " + (previous === commit ? "unchanged" : "updated") + "; commit=" + commit.slice(0, 12) + "; fetch=" + ((Date.now() - started) / 1000).toFixed(2) + "s");

	mkdirSync(path.dirname(dest), { recursive: true });
	const temp = mkdtempSync(path.join(path.dirname(dest), ".content-sync-"));
	try {
		const snapshot = path.join(temp, "snapshot");
		mkdirSync(snapshot);
		const env = { GIT_INDEX_FILE: path.join(temp, "index") };
		git(["--git-dir=" + cache, "read-tree", commit], env, "snapshot index");
		git(["--git-dir=" + cache, "--work-tree=" + snapshot, "checkout-index", "--all", "--force"], env, "snapshot checkout");
		rmSync(dest, { recursive: true, force: true });
		renameSync(snapshot, dest);
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
	return commit;
}
