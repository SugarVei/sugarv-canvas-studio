import type { Project } from "./model";

const DATABASE = "sugarv-canvas-studio";
const STORE = "drafts";
const KEY = "working-document";
const BACKUP_KEY = "sugarv-canvas-studio:working-document";
type Draft = { version: 1; saved: number; project: Project };

let connection: Promise<IDBDatabase> | undefined;
let lastTimestamp = 0;

function database(): Promise<IDBDatabase> {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE))
          request.result.createObjectStore(STORE);
      };
      request.onblocked = () =>
        reject(new Error("草稿数据库正在被其他窗口使用"));
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          connection = undefined;
        };
        resolve(db);
      };
    }).catch((error) => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

function readBackup(): Draft | undefined {
  const value = localStorage.getItem(BACKUP_KEY);
  return value ? (JSON.parse(value) as Draft) : undefined;
}

function validDraft(value: Draft | undefined): value is Draft {
  return (
    value?.version === 1 &&
    Number.isFinite(value.saved) &&
    Array.isArray(value.project?.items) &&
    Number.isFinite(value.project?.pages?.desktop?.w) &&
    Number.isFinite(value.project?.pages?.mobile?.w)
  );
}

export async function loadDraft(): Promise<Project | null> {
  let backup: Draft | undefined;
  let backupAccessible = false;
  try {
    backup = readBackup();
    backupAccessible = true;
  } catch {
    // IndexedDB can still work when localStorage is unavailable.
  }
  let record: Draft | undefined;
  try {
    const db = await database();
    record = await new Promise<Draft | undefined>((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).get(KEY);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    // A backup can recover the page when private mode or a browser policy disables IndexedDB.
    const accessDenied =
      typeof indexedDB === "undefined" ||
      (error instanceof DOMException &&
        ["SecurityError", "InvalidStateError", "NotAllowedError"].includes(
          error.name,
        ));
    if (!validDraft(backup) && !(backupAccessible && accessDenied)) throw error;
  }
  const drafts = [record, backup]
    .filter(validDraft)
    .sort((a, b) => b.saved - a.saved);
  const latest = drafts[0];
  if (latest) lastTimestamp = Math.max(lastTimestamp, latest.saved);
  return latest?.project ?? null;
}

// Transactions open in invocation order, including calls made while open() is pending.
// Each promise settles only when its transaction commits or a fallback write finishes.
export async function saveDraft(project: Project): Promise<void> {
  lastTimestamp = Math.max(Date.now(), lastTimestamp + 1);
  const draft: Draft = { version: 1, saved: lastTimestamp, project };
  try {
    const db = await database();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("草稿事务中断"));
      tx.onerror = () => reject(tx.error);
      tx.objectStore(STORE).put(draft, KEY);
    });
  } catch {
    try {
      const backup = readBackup();
      if (!validDraft(backup) || backup.saved <= draft.saved) {
        localStorage.setItem(BACKUP_KEY, JSON.stringify(draft));
      }
    } catch {
      throw new Error("本地存储空间不足或不可用，草稿未保存。");
    }
  }
}
