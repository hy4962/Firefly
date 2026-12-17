import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { syncRemoteContent } from "./sync-content-git.mjs";

test("persistent Git cache syncs changes and deletions, and fails closed", () => {
	const root = mkdtempSync(path.join(tmpdir(), "firefly-sync-test-"));
	const src = path.join(root, "source");
	const dest = path.join(root, "build", "src", "site-content");
	const cacheRoot = path.join(root, "cache");
	const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
	try {
		git("init", "-q", "-b", "main", src);
		git("-C", src, "config", "user.email", "test@example.com");
		git("-C", src, "config", "user.name", "test");
		writeFileSync(path.join(src, "article.md"), "original");
		writeFileSync(path.join(src, "removed.md"), "remove me");
		git("-C", src, "add", ".");
		git("-C", src, "commit", "-qm", "first");
		const url = pathToFileURL(src).href;
		const opts = { url, ref: "main", cacheRoot, dest };
		const first = syncRemoteContent(opts);
		assert.equal(readFileSync(path.join(dest, "article.md"), "utf8"), "original");
		assert.equal(syncRemoteContent(opts), first);
		assert.equal(existsSync(path.join(dest, ".git")), false);
		writeFileSync(path.join(src, "article.md"), "updated");
		rmSync(path.join(src, "removed.md"));
		writeFileSync(path.join(src, "new.md"), "new");
		git("-C", src, "add", "-A");
		git("-C", src, "commit", "-qm", "update");
		const second = syncRemoteContent(opts);
		assert.notEqual(first, second);
		assert.equal(readFileSync(path.join(dest, "article.md"), "utf8"), "updated");
		assert.equal(existsSync(path.join(dest, "removed.md")), false);
		assert.equal(existsSync(path.join(dest, "new.md")), true);
		git("-C", src, "tag", "-a", "v1", "-m", "test");
		assert.equal(syncRemoteContent({ ...opts, ref: "v1" }), second);
		for (const c of readdirSync(cacheRoot)) {
			const d = path.join(cacheRoot, c);
			assert.equal(existsSync(path.join(d, "FETCH_HEAD")), false);
			assert.equal(readFileSync(path.join(d, "config"), "utf8").includes(url), false);
		}
		assert.throws(() => syncRemoteContent({ ...opts, ref: "nonexistent" }), /content fetch failed/);
		assert.equal(readFileSync(path.join(dest, "article.md"), "utf8"), "updated");
		assert.deepEqual(readdirSync(path.dirname(dest)), ["site-content"]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
