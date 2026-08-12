const fs = require("fs");
const path = require("path");

function fsyncDirectorySync(fsModule, directoryPath) {
  let descriptor;
  try {
    descriptor = fsModule.openSync(directoryPath, "r");
    fsModule.fsyncSync(descriptor);
  } finally {
    if (descriptor !== undefined) fsModule.closeSync(descriptor);
  }
}

function writeSyncedFileSync(fsModule, filePath, content) {
  let descriptor;
  try {
    descriptor = fsModule.openSync(filePath, "w", 0o600);
    fsModule.writeFileSync(descriptor, content, "utf8");
    fsModule.fsyncSync(descriptor);
  } finally {
    if (descriptor !== undefined) fsModule.closeSync(descriptor);
  }
}

function atomicWriteStringSync(filePath, content, { fsModule = fs, preserveBackup = true } = {}) {
  const directoryPath = path.dirname(filePath);
  const tempFilePath = `${filePath}.tmp`;
  const backupFilePath = `${filePath}.bak`;
  fsModule.mkdirSync(directoryPath, { recursive: true });

  try {
    writeSyncedFileSync(fsModule, tempFilePath, String(content));
    if (preserveBackup && fsModule.existsSync(filePath)) {
      fsModule.copyFileSync(filePath, backupFilePath);
    }
    fsModule.renameSync(tempFilePath, filePath);
    fsyncDirectorySync(fsModule, directoryPath);
  } catch (error) {
    try {
      if (fsModule.existsSync(tempFilePath)) fsModule.unlinkSync(tempFilePath);
    } catch (cleanupError) {
      console.error("[storage] 清理临时项目文件失败", { tempFilePath, cleanupError });
    }
    console.error("[storage] 原子写入项目文件失败", { filePath, error });
    throw error;
  }
}

function atomicWriteJsonSync(filePath, value, options = {}) {
  atomicWriteStringSync(filePath, JSON.stringify(value, null, 2), options);
}

function recoverJsonDocumentSync(filePath, { fsModule = fs } = {}) {
  try {
    return JSON.parse(fsModule.readFileSync(filePath, "utf8"));
  } catch (primaryError) {
    const backupFilePath = `${filePath}.bak`;
    try {
      const backupRaw = fsModule.readFileSync(backupFilePath, "utf8");
      const recovered = JSON.parse(backupRaw);
      atomicWriteStringSync(filePath, backupRaw, { fsModule, preserveBackup: false });
      console.error("[storage] 主项目文件损坏，已从备份恢复", { filePath, primaryError });
      return recovered;
    } catch (backupError) {
      const error = new Error(`项目文件及备份均无法读取：${primaryError.message}; ${backupError.message}`);
      error.cause = primaryError;
      throw error;
    }
  }
}

module.exports = {
  atomicWriteJsonSync,
  atomicWriteStringSync,
  recoverJsonDocumentSync
};
