import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reserve, isManaged } from "./numbers.mjs";

test("new Matrix IDs persist without reusing reserved or retired IDs", t => {
  const temp = mkdtempSync(join(tmpdir(), "matrix-id-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const file = join(temp, "next");
  writeFileSync(join(temp, "next-matrix-id"), "10019");
  assert.equal(reserve(file), "0dm01");
  assert.equal(reserve(file), "0dm02");
  for (const n of [9, 99, 999]) {
    writeFileSync(file, String(n));
    assert.equal(reserve(file), "0dm" + String(n).padStart(2, "0"));
    assert.equal(reserve(file), "0dm" + (n + 1));
  }
  writeFileSync(file, "9999");
  assert.equal(reserve(file), "0dm9999");
  assert.equal(reserve(file), "0dm10019");
  assert.equal(reserve(file), "0dm10020");
  writeFileSync(file, "invalid");
  assert.throws(() => reserve(file));
});
test("namespace preserves legacy guests and excludes native accounts", () => {
  for (const n of ["01", "09", "10", "99", "100", "1000", "9999"])
    assert.ok(isManaged("@0dm" + n + ":matrix.0dm.cn"));
  for (const n of ["00", "1", "001", "010"])
    assert.equal(isManaged("@0dm" + n + ":matrix.0dm.cn"), false);
  for (const n of [10000,10001,10002,10008,10009,10010,10100,11000,20000,99999,100000])
    assert.equal(isManaged("@0dm" + n + ":matrix.0dm.cn"), n >= 10009);
  assert.ok(isManaged("@chiba_" + "a".repeat(24) + ":matrix.0dm.cn"));
  for (const id of ["@heyuan:matrix.0dm.cn","@0dm10009:example.org","@tearoom:matrix.0dm.cn"])
    assert.equal(isManaged(id), false);
});
