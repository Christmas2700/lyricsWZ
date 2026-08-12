const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  atomicWriteJsonSync,
  recoverJsonDocumentSync
} = require("../electron/atomicJsonFile.cjs");

test("atomic write preserves the previous valid document as .bak", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lyrics-atomic-"));
  const filePath = path.join(dir, "project.json");
  fs.writeFileSync(filePath, JSON.stringify({ version: 1 }), "utf8");

  atomicWriteJsonSync(filePath, { version: 2 });

  assert.deepEqual(JSON.parse(fs.readFileSync(filePath, "utf8")), { version: 2 });
  assert.deepEqual(JSON.parse(fs.readFileSync(`${filePath}.bak`, "utf8")), { version: 1 });
  assert.equal(fs.existsSync(`${filePath}.tmp`), false);
});

test("failed replacement leaves the original document readable and cleans temp data", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lyrics-atomic-fail-"));
  const filePath = path.join(dir, "project.json");
  fs.writeFileSync(filePath, JSON.stringify({ stable: true }), "utf8");
  const fsModule = {
    ...fs,
    renameSync() {
      throw new Error("rename blocked");
    }
  };

  assert.throws(
    () => atomicWriteJsonSync(filePath, { stable: false }, { fsModule }),
    /rename blocked/
  );
  assert.deepEqual(JSON.parse(fs.readFileSync(filePath, "utf8")), { stable: true });
  assert.equal(fs.existsSync(`${filePath}.tmp`), false);
});

test("recovery restores a valid backup when the primary JSON is truncated", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lyrics-recover-"));
  const filePath = path.join(dir, "project.json");
  fs.writeFileSync(filePath, "{", "utf8");
  fs.writeFileSync(`${filePath}.bak`, JSON.stringify({ recovered: true }), "utf8");

  const recovered = recoverJsonDocumentSync(filePath);

  assert.deepEqual(recovered, { recovered: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(filePath, "utf8")), { recovered: true });
});
