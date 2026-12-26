"use client";

import { useEffect, useState } from "react";
import { DatabaseBackup, Download } from "lucide-react";
import { makeZip } from "../lib/zip";
import { useI18n } from "./I18nProvider";

function sizeLabel(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function when(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value || "");
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}

async function getJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error("backup");
  return response.json();
}

export default function BackupPanel() {
  const { t } = useI18n();
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    getJson("/api/backup").then(setInfo).catch(() => setError(t.backupFailed));
  }, [t.backupFailed]);

  async function downloadFull() {
    setBusy(true);
    setError("");
    try {
      const meta = await getJson("/api/backup");
      setInfo(meta);
      const tables = {};
      for (const name of meta.tables) {
        setProgress(`${t.backupReading} ${name}`);
        tables[name] = await getJson(`/api/backup?table=${encodeURIComponent(name)}`);
      }
      const entries = [];
      const encoder = new TextEncoder();
      let done = 0;
      for (const file of meta.files) {
        setProgress(`${t.backupFiles} ${done + 1}/${meta.files.length}`);
        const response = await fetch(`/api/backup?file=${encodeURIComponent(file.path)}`, { cache: "no-store" });
        if (response.ok) entries.push({ name: `files/${file.path}`, data: new Uint8Array(await response.arrayBuffer()) });
        done += 1;
      }
      const takenAt = new Date().toISOString();
      const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      const counts = Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.length]));
      const manifest = { app: "almsar-accounts", takenAt, day, counts, files: entries.map((entry) => entry.name) };
      entries.unshift(
        { name: "manifest.json", data: encoder.encode(JSON.stringify(manifest, null, 2)) },
        { name: "database.json", data: encoder.encode(JSON.stringify({ ...manifest, tables }, null, 2)) }
      );
      const blob = makeZip(entries);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `almsar-backup-${day}.zip`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      setProgress(`${t.backupDone} ${sizeLabel(blob.size)}`);
    } catch {
      setError(t.backupFailed);
      setProgress("");
    } finally {
      setBusy(false);
    }
  }

  const rows = info ? info.tables.length : 0;
  const fileBytes = info ? info.files.reduce((sum, file) => sum + (Number(file.size) || 0), 0) : 0;

  return (
    <section className="panel master-form backup-panel" style={{ margin: 22 }}>
      <div className="backup-hero">
        <span className="backup-mark"><DatabaseBackup size={26} /></span>
        <div>
          <h2>{t.backupTitle}</h2>
          <p className="lead">{t.backupLead}</p>
        </div>
      </div>
      {info ? (
        <div className="backup-stats">
          <div><span>{t.backupTables}</span><b>{rows}</b></div>
          <div><span>{t.backupFileCount}</span><b>{info.files.length}</b></div>
          <div><span>{t.backupFileSize}</span><b>{sizeLabel(fileBytes)}</b></div>
        </div>
      ) : null}
      <div className="backup-actions">
        <button className="btn backup-btn" type="button" disabled={busy || !info} onClick={downloadFull}>
          <Download size={16} /> {busy ? t.backupWorking : t.backupDownload}
        </button>
        {progress ? <span className="k">{progress}</span> : null}
        {error ? <span className="red">{error}</span> : null}
      </div>
      <p className="k backup-note">{t.backupNote}</p>

      <h3 className="backup-sub">{t.backupDaily}</h3>
      <p className="lead">{t.backupDailyLead}</p>
      {!info ? null : info.backups.length === 0 ? (
        <p className="k">{t.backupNone}</p>
      ) : (
        <div className="people-list">
          {info.backups.map((row) => (
            <article className="person-row" key={row.day}>
              <span className="person-copy">
                <b>{row.day}</b>
                <small>{when(row.createdAt)} · {row.tables} {t.backupTables} · {row.rows} {t.backupRows}</small>
              </span>
              <a className="btn ghost backup-btn" href={`/api/backup?day=${row.day}`} download>
                <Download size={16} /> {t.download}
              </a>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
