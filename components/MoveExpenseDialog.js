"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Car, Search, Wallet, X } from "lucide-react";
import { moveExpenseAction } from "../app/actions";
import { useI18n } from "./I18nProvider";
import { aed } from "../lib/money";

const TEXT = {
  en: {
    title: "Move expense",
    current: "Current location",
    choose: "Choose where to move this expense",
    general: "General expenses",
    here: "Current",
    move: "Move",
    moving: "Moving…",
    close: "Close",
    none: "No vehicle matches this search.",
    note: "The amount, date, notes, and receipt will move with the expense.",
    done: "Expense moved to",
    changed: "This expense was changed or moved. Close this window and try again.",
    failed: "Could not move the expense. Please try again.",
    stale: "This expense was moved to another location. Open it there to edit it.",
  },
  ar: {
    title: "نقل المصروف",
    current: "المكان الحالي",
    choose: "اختر المكان الذي تريد نقل المصروف إليه",
    general: "المصاريف العامة",
    here: "الحالي",
    move: "نقل",
    moving: "جارٍ النقل…",
    close: "إغلاق",
    none: "لا توجد مركبة تطابق البحث.",
    note: "سيتم نقل المبلغ والتاريخ والملاحظات والإيصال مع المصروف.",
    done: "تم نقل المصروف إلى",
    changed: "تم تغيير هذا المصروف أو نقله. أغلق هذه النافذة وحاول مرة أخرى.",
    failed: "تعذر نقل المصروف. حاول مرة أخرى.",
    stale: "تم نقل هذا المصروف إلى مكان آخر. افتحه من مكانه الجديد لتعديله.",
  },
};

export function moveExpenseText(lang) {
  return TEXT[lang] || TEXT.en;
}

function displayDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value || "";
}

export default function MoveExpenseDialog({ expense, vehicles, onClose, onMoved }) {
  const { t, lang } = useI18n();
  const text = moveExpenseText(lang);
  const [query, setQuery] = useState("");
  const [destination, setDestination] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef(null);
  const busyRef = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    function onKey(event) {
      if (event.key === "Escape" && !busyRef.current) {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key === "Tab" && dialogRef.current) {
        const items = [...dialogRef.current.querySelectorAll("button:not(:disabled), input:not(:disabled)")];
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialogRef.current)) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  const sourceVehicle = vehicles.find((vehicle) => vehicle.id === expense.vehicleId);
  const label = (vehicle) => [vehicle?.vehicleType, vehicle?.vehicleNumber].filter(Boolean).join(" · ") || t.vehicle;
  const source = expense.kind === "general" ? text.general : label(sourceVehicle);
  const search = query.trim().toLowerCase();
  const shown = vehicles.filter((vehicle) => `${vehicle.vehicleNumber} ${vehicle.vehicleType}`.toLowerCase().includes(search));

  async function submit() {
    if (!destination || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await moveExpenseAction({
        id: expense.id,
        from: expense.kind,
        fromVehicleId: expense.kind === "vehicle" ? expense.vehicleId : "",
        to: destination.kind,
        toVehicleId: destination.vehicleId || "",
      });
      if (result?.ok) {
        onMoved(`${text.done} ${destination.label}`);
        return;
      }
      setError(result?.error === "changed" ? text.changed : text.failed);
    } catch {
      setError(text.failed);
    }
    busyRef.current = false;
    setBusy(false);
  }

  function option(kind, vehicle) {
    const isCurrent = kind === expense.kind && (kind === "general" || vehicle.id === expense.vehicleId);
    const selected = destination && destination.kind === kind && (kind === "general" || destination.vehicleId === vehicle.id);
    const name = kind === "general" ? text.general : label(vehicle);
    return (
      <button
        key={kind === "general" ? "general" : vehicle.id}
        type="button"
        className={selected ? "move-option selected" : "move-option"}
        aria-pressed={Boolean(selected)}
        disabled={isCurrent || busy}
        onClick={() => {
          setDestination({ kind, vehicleId: vehicle?.id || "", label: name });
          setError("");
        }}
      >
        <span className="move-option-icon">{kind === "general" ? <Wallet size={18} /> : <Car size={18} />}</span>
        <span className="move-option-copy">
          <b>{kind === "general" ? text.general : vehicle.vehicleNumber || t.vehicle}</b>
          <small>{kind === "general" ? t.generalLead : vehicle.vehicleType}</small>
        </span>
        {isCurrent ? <em>{text.here}</em> : <span className="move-radio" aria-hidden="true" />}
      </button>
    );
  }

  return createPortal(
    <div className="dialog-backdrop move-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busyRef.current) onClose();
    }}>
      <div className="dialog-card move-dialog" role="dialog" aria-modal="true" aria-labelledby="move-expense-title" ref={dialogRef} tabIndex={-1}>
        <div className="dialog-head">
          <h2 id="move-expense-title">{text.title}</h2>
          <button className="move-close" type="button" aria-label={text.close} disabled={busy} onClick={onClose}><X size={20} /></button>
        </div>
        <div className="dialog-body">
          <div className="move-summary">
            <div>
              <b>{expense.description}</b>
              <small>{displayDate(expense.date)}</small>
              <small>{text.current}: {source}</small>
            </div>
            <strong>{aed(expense.amount)}</strong>
          </div>
          <p className="move-note">{text.choose}</p>
          <label className="search">
            <Search size={16} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.searchVehicle} aria-label={t.searchVehicle} disabled={busy} />
          </label>
          <div className="move-options">
            {option("general", null)}
            {shown.map((vehicle) => option("vehicle", vehicle))}
            {shown.length === 0 ? <p className="move-note">{text.none}</p> : null}
          </div>
          <p className="move-note">{text.note}</p>
          {error ? <div className="errors" role="alert">{error}</div> : null}
        </div>
        <div className="dialog-foot move-foot">
          <button className="btn ghost" type="button" disabled={busy} onClick={onClose}>{t.cancel}</button>
          <button className="btn" type="button" disabled={!destination || busy} onClick={submit}>{busy ? text.moving : text.move}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
