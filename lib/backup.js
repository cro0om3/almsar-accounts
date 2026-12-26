import { allFresh, define, once, run } from "./local-db";

const SKIP = new Set(["db_backups"]);
const KEEP_DAYS = 30;

function ensureBackups() {
  return once("dbBackups", () => define(`create table if not exists db_backups (
    day text primary key,
    createdAt text,
    tables integer,
    rows integer,
    payload text
  )`));
}

function safeName(name) {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}

export async function listTables() {
  const rows = process.env.SUPABASE_DB_URL
    ? await allFresh("select table_name as name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1")
    : await allFresh("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by 1");
  return rows.map((row) => row.name).filter((name) => safeName(name) && !SKIP.has(name));
}

function plainValue(value) {
  if (value == null) return null;
  if (Buffer.isBuffer(value)) return { $bytes: value.toString("base64") };
  if (value instanceof Uint8Array) return { $bytes: Buffer.from(value).toString("base64") };
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Date) return value.toISOString();
  return value;
}

export async function readTable(name) {
  const tables = await listTables();
  if (!tables.includes(name)) return null;
  const rows = name === "app_files"
    ? await allFresh("select path, mime, updatedAt from app_files order by path")
    : await allFresh(`select * from "${name}"`);
  return rows.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, plainValue(value)])));
}

export async function fileIndex() {
  try {
    return await allFresh("select path, mime, octet_length(bytes) as size from app_files order by path");
  } catch {
    const rows = await allFresh("select path, mime, length(bytes) as size from app_files order by path");
    return rows;
  }
}

export async function fileBytes(path) {
  const row = (await allFresh("select mime, bytes from app_files where path = ?", [path]))[0];
  if (!row?.bytes) return null;
  return { mime: row.mime || "application/octet-stream", bytes: Buffer.isBuffer(row.bytes) ? row.bytes : Buffer.from(row.bytes) };
}

export function dubaiDay(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export async function snapshot() {
  const tables = {};
  let rows = 0;
  for (const name of await listTables()) {
    const data = name === "app_files"
      ? await allFresh("select path, mime, updatedAt from app_files order by path")
      : await readTable(name);
    tables[name] = data || [];
    rows += tables[name].length;
  }
  return { app: "almsar-accounts", takenAt: new Date().toISOString(), day: dubaiDay(), tables, counts: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length])), rows };
}

export async function saveDailyBackup() {
  await ensureBackups();
  const day = dubaiDay();
  const existing = (await allFresh("select day from db_backups where day = ?", [day]))[0];
  if (existing) return { day, saved: false };
  const snap = await snapshot();
  await run(
    "insert into db_backups (day, createdAt, tables, rows, payload) values (?, ?, ?, ?, ?)",
    [day, snap.takenAt, Object.keys(snap.tables).length, snap.rows, JSON.stringify(snap)]
  );
  const old = await allFresh("select day from db_backups order by day desc");
  for (const row of old.slice(KEEP_DAYS)) await run("delete from db_backups where day = ?", [row.day]);
  return { day, saved: true };
}

export async function listBackups() {
  await ensureBackups();
  return allFresh("select day, createdAt, tables, rows from db_backups order by day desc");
}

export async function readBackup(day) {
  await ensureBackups();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return (await allFresh("select payload from db_backups where day = ?", [day]))[0]?.payload || null;
}
