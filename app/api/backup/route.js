import { cookies } from "next/headers";
import { readSessionToken } from "../../../lib/access";
import { fileBytes, fileIndex, listBackups, listTables, readBackup, readTable, saveDailyBackup } from "../../../lib/backup";

export const dynamic = "force-dynamic";

async function adminOnly() {
  const jar = await cookies();
  const session = readSessionToken(jar.get("almsar_gate")?.value || "");
  return session?.role === "admin";
}

export async function GET(request) {
  if (!(await adminOnly())) return Response.json({ error: "admin" }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const table = params.get("table");
  const file = params.get("file");
  const day = params.get("day");

  if (table) {
    const rows = await readTable(table);
    if (!rows) return Response.json({ error: "table" }, { status: 404 });
    return Response.json(rows);
  }
  if (file) {
    const stored = await fileBytes(file);
    if (!stored) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(stored.bytes), { headers: { "Content-Type": stored.mime, "Cache-Control": "no-store" } });
  }
  if (day) {
    const payload = await readBackup(day);
    if (!payload) return Response.json({ error: "day" }, { status: 404 });
    return new Response(payload, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="almsar-backup-${day}.json"`,
      },
    });
  }
  await saveDailyBackup().catch(() => null);
  const [tables, files, backups] = await Promise.all([listTables(), fileIndex(), listBackups()]);
  return Response.json({ tables, files, backups });
}
