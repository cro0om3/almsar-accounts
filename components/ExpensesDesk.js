"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, ImagePlus, Pencil, Search, Trash2, Wallet } from "lucide-react";
import MoveExpenseDialog, { moveExpenseText } from "./MoveExpenseDialog";
import { deleteExpenseAction, saveExpenseAction } from "../app/actions";
import DateField from "./DateField";
import FilePick from "./FilePick";
import { flashSaved } from "./SavedToast";
import { useI18n } from "./I18nProvider";
import { aed } from "../lib/money";

const CATEGORIES = ["rent", "fuel", "maintenance", "insurance", "registration", "driver", "purchase", "petty", "office", "other"];
const LEGACY = {
  Fuel: "fuel",
  Maintenance: "maintenance",
  Insurance: "insurance",
  Registration: "registration",
  "Driver Salary": "driver",
  Purchase: "purchase",
  Other: "other",
};

function today() {
  return new Date().toISOString().slice(0, 10);
}

function blankForm(category) {
  return { id: "", description: "", amount: "", date: today(), category, notes: "", receipt: null, preview: "", receiptPath: "", clearReceipt: false };
}

function isPdf(file, path) {
  return file?.type === "application/pdf" || /\.pdf$/i.test(file?.name || "") || /\.pdf$/i.test(path || "");
}

export default function ExpensesDesk({ vehicles, general }) {
  const { t, lang } = useI18n();
  const moveText = moveExpenseText(lang);
  const router = useRouter();
  const [moving, setMoving] = useState(null);
  const [moveNotice, setMoveNotice] = useState("");
  const [refreshingMove, startMoveTransition] = useTransition();
  const [mode, setMode] = useState("all");
  const [query, setQuery] = useState("");
  const [allQuery, setAllQuery] = useState("");
  const [vehicleId, setVehicleId] = useState(vehicles[0]?.id || "");
  const [generalId, setGeneralId] = useState("");
  const fileRef = useRef(null);
  const [form, setForm] = useState(blankForm("fuel"));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState(null);

  useEffect(() => {
    if (!photo) return undefined;
    function onKey(event) {
      if (event.key === "Escape") setPhoto(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [photo]);

  useEffect(() => {
    if (!moveNotice) return undefined;
    const timer = setTimeout(() => setMoveNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [moveNotice]);

  const labels = {
    fuel: t.catFuel,
    maintenance: t.catMaintenance,
    insurance: t.catInsurance,
    registration: t.catRegistration,
    driver: t.catDriver,
    purchase: t.catPurchase,
    rent: t.catRent,
    petty: t.catPetty,
    office: t.catOffice,
    other: t.catOther,
  };

  function categoryLabel(value) {
    const key = LEGACY[value] || value;
    return labels[key] || value || labels.other;
  }

  const vehicleRows = useMemo(() => {
    const text = query.trim().toLowerCase();
    return vehicles.filter((vehicle) => `${vehicle.vehicleNumber} ${vehicle.vehicleType}`.toLowerCase().includes(text));
  }, [vehicles, query]);

  const currentVehicle = vehicles.find((vehicle) => vehicle.id === vehicleId) || null;
  const currentGeneral = general.find((row) => row.id === generalId) || null;
  const vehicleLabel = (vehicle) => [vehicle?.vehicleType, vehicle?.vehicleNumber].filter(Boolean).join(" · ") || t.vehicle;
  const allRows = useMemo(() => {
    const labels = new Map(vehicles.map((vehicle) => [vehicle.id, vehicleLabel(vehicle)]));
    return [
      ...vehicles.flatMap((vehicle) => vehicle.expenses.map((row) => ({ ...row, kind: "vehicle", where: labels.get(vehicle.id) }))),
      ...general.map((row) => ({ ...row, kind: "general", where: t.generalExpenses })),
    ].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  }, [vehicles, general, t.generalExpenses, t.vehicle]);
  const allSpent = allRows.reduce((sum, row) => sum + row.amount, 0);
  const allShown = useMemo(() => {
    const text = allQuery.trim().toLowerCase();
    if (!text) return allRows;
    return allRows.filter((row) => `${row.description} ${row.notes} ${row.where} ${categoryLabel(row.category)}`.toLowerCase().includes(text));
  }, [allRows, allQuery]);
  const history = mode === "all" ? allShown : mode === "vehicle" ? currentVehicle?.expenses || [] : general;
  const spent = history.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);

  function openAll() {
    setMode("all");
    setError("");
    requestAnimationFrame(() => {
      document.getElementById("vehicle-card-all")?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    });
  }

  function openGeneral() {
    setMode("general");
    setError("");
    setForm(blankForm("rent"));
    setGeneralId("");
    requestAnimationFrame(() => {
      document.getElementById("vehicle-card-general")?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    });
  }

  function openVehicle(id) {
    setMode("vehicle");
    setVehicleId(id);
    setError("");
    setForm(blankForm("fuel"));
    requestAnimationFrame(() => {
      document.getElementById(`vehicle-card-${id}`)?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    });
  }

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function onSubmit(event) {
    event.preventDefault();
    setError("");
    if (!form.description.trim() || Number(form.amount) <= 0) {
      setError(t.requiredExpense);
      return;
    }
    if (mode === "vehicle" && !currentVehicle) return;
    const body = new FormData();
    body.set("id", form.id || "");
    body.set("kind", mode);
    body.set("vehicleId", currentVehicle?.id || "");
    body.set("receiptPath", form.clearReceipt ? "" : (form.receiptPath || ""));
    if (form.clearReceipt) body.set("clearReceipt", "1");
    body.set("description", form.description.trim());
    body.set("amount", form.amount);
    body.set("date", form.date);
    body.set("category", form.category);
    body.set("notes", form.notes);
    if (form.receipt) body.set("receipt", form.receipt);
    setSaving(true);
    const result = await saveExpenseAction(body);
    setSaving(false);
    if (result?.error) {
      setError(result.error === "moved" ? moveText.stale : t.requiredExpense);
      if (result.error === "moved") {
        setForm(blankForm(mode === "general" ? "rent" : "fuel"));
        setGeneralId("");
        router.refresh();
      }
      return;
    }
    setForm(blankForm(mode === "general" ? form.category : "fuel"));
    if (fileRef.current) fileRef.current.value = "";
    flashSaved();
    router.refresh();
  }

  function edit(row) {
    const kind = row.kind || mode;
    if (mode === "all") {
      if (kind === "general") openGeneral();
      else openVehicle(row.vehicleId);
    }
    const category = LEGACY[row.category] || row.category || (kind === "general" ? "rent" : "fuel");
    setForm({
      id: row.id,
      description: row.description || "",
      amount: String(row.amount ?? ""),
      date: row.date || today(),
      category: labels[category] ? category : "other",
      notes: row.notes || "",
      receipt: null,
      preview: "",
      receiptPath: row.receiptPath || "",
      clearReceipt: false,
    });
    if (fileRef.current) fileRef.current.value = "";
    setGeneralId(kind === "general" ? row.id : "");
    requestAnimationFrame(() => document.querySelector(".expense-form")?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }

  async function remove(kind, id) {
    if (!window.confirm(t.delete)) return;
    await deleteExpenseAction(kind, id);
    if (id === generalId) setGeneralId("");
    router.refresh();
  }

  function openMove(row) {
    const kind = row.kind || (mode === "general" ? "general" : "vehicle");
    setMoving({ ...row, kind, vehicleId: kind === "vehicle" ? row.vehicleId || currentVehicle?.id || "" : "" });
  }

  function moved(message) {
    if (moving && form.id === moving.id) {
      setForm(blankForm(mode === "general" ? "rent" : "fuel"));
      setGeneralId("");
      if (fileRef.current) fileRef.current.value = "";
    }
    setMoving(null);
    setMoveNotice(message);
    startMoveTransition(() => router.refresh());
  }

  const generalTotal = general.reduce((sum, row) => sum + row.amount, 0);

  return (
    <div className="desk-page">
      <div className="desk finance">
        <aside className="desk-list">
          <header className="finance-head">
            <h1>{t.expensesMenu}</h1>
            <p>{t.expenseLead}</p>
            <label className="search">
              <Search size={16} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.searchVehicle} />
            </label>
          </header>
          <div className="desk-scroll">
            <div className="vehicle-swipe">
              <button id="vehicle-card-all" type="button" className={mode === "all" ? "finance-card on" : "finance-card"} onClick={openAll}>
                <b>{t.allExpenses}</b>
                <span>{t.allLead}</span>
                {allRows.length ? <strong>{aed(allSpent)}</strong> : <em>{t.noExpenses}</em>}
              </button>
              <button id="vehicle-card-general" type="button" className={mode === "general" ? "finance-card on" : "finance-card"} onClick={openGeneral}>
                <b>{t.generalExpenses}</b>
                <span>{t.generalLead}</span>
                {general.length ? <strong>{aed(generalTotal)}</strong> : <em>{t.noGeneral}</em>}
              </button>
              {vehicleRows.map((vehicle) => {
                const total = vehicle.expenses.reduce((sum, row) => sum + row.amount, 0);
                const selected = mode === "vehicle" && vehicle.id === currentVehicle?.id;
                return (
                  <button id={`vehicle-card-${vehicle.id}`} key={vehicle.id} type="button" className={selected ? "finance-card on" : "finance-card"} onClick={() => openVehicle(vehicle.id)}>
                    <b>{vehicle.vehicleType || t.vehicle}</b>
                    <span>{vehicle.vehicleNumber}</span>
                    {vehicle.expenses.length ? <strong>{aed(total)}</strong> : <em>{t.noExpenses}</em>}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
        <section className="desk-detail">
          {mode === "vehicle" && !currentVehicle ? (
            <div className="desk-blank">
              <div className="blank-icon"><Wallet size={28} /></div>
              <h2>{t.selectVehicle}</h2>
              <p>{t.vehicleExpenseLead}</p>
            </div>
          ) : (
            <>
              <div className="detail-top">
                <div>
                  <h2>{mode === "all" ? t.allExpenses : mode === "vehicle" ? (currentVehicle.vehicleType || t.vehicle) : t.generalExpenses}</h2>
                  <p>{mode === "all" ? t.allLead : mode === "vehicle" ? currentVehicle.vehicleNumber : t.generalLead}</p>
                </div>
                <b className="money">{t.spent}: {aed(spent)}</b>
              </div>
              {mode === "all" ? (
                <label className="search all-search">
                  <Search size={16} />
                  <input value={allQuery} onChange={(event) => setAllQuery(event.target.value)} placeholder={t.searchExpenses} />
                </label>
              ) : (
              <form className="panel expense-form" onSubmit={onSubmit}>
                <h3>{form.id ? t.edit : t.addExpense}</h3>
                <div className="master-grid">
                  <label>{t.description}
                    <input value={form.description} onChange={(event) => update("description", event.target.value)} placeholder={t.expenseDetails} />
                  </label>
                  <label>{t.amount}
                    <input type="number" min="0" step="0.01" value={form.amount} onChange={(event) => update("amount", event.target.value)} />
                  </label>
                  <label>{t.date}
                    <DateField value={form.date} onChange={(date) => update("date", date)} />
                  </label>
                  <label>{t.category}
                    <select value={form.category} onChange={(event) => update("category", event.target.value)}>
                      {CATEGORIES.map((key) => <option key={key} value={key}>{labels[key]}</option>)}
                    </select>
                  </label>
                  <label>{t.notes}
                    <textarea value={form.notes} onChange={(event) => update("notes", event.target.value)} />
                  </label>
                  <FilePick
                    label={t.receipt}
                    file={form.receipt}
                    preview={form.receiptPath && !form.clearReceipt ? `/api/receipts/${form.receiptPath}` : ""}
                    storedName={form.receiptPath}
                    inputRef={fileRef}
                    onChange={(file) => setForm((current) => ({ ...current, receipt: file, preview: "", clearReceipt: false }))}
                    onClear={() => setForm((current) => ({ ...current, receipt: null, preview: "", receiptPath: "", clearReceipt: true }))}
                  />
                </div>
                {error ? <div className="errors">{error}</div> : null}
                <div className="detail-actions">
                  <button className="btn" type="submit" disabled={saving}>{t.save}</button>
                </div>
              </form>
              )}
              <div className="expense-list">
                {history.length === 0 ? <p className="desk-empty">{mode === "all" ? (allRows.length ? t.noExpenseMatch : t.noExpenses) : mode === "vehicle" ? t.noExpenses : t.noGeneral}</p> : history.map((row) => (
                  <article className={`expense-row ${row.id === currentGeneral?.id ? "on" : ""}`} key={row.id}>
                    {row.receiptPath ? (
                      <button
                        className={isPdf(null, row.receiptPath) ? "receipt-empty" : "expense-shot"}
                        type="button"
                        title={row.description || t.receipt}
                        onClick={() => setPhoto({ src: `/api/receipts/${row.receiptPath}`, pdf: isPdf(null, row.receiptPath), title: row.description || t.receipt })}
                      >
                        {isPdf(null, row.receiptPath) ? "PDF" : <img src={`/api/receipts/${row.receiptPath}`} alt={row.description || t.receipt} />}
                      </button>
                    ) : <span className="receipt-empty"><ImagePlus size={16} /></span>}
                    <div>
                      <b>{row.description}</b>
                      <small>{mode === "all" ? <span className="tag">{row.where}</span> : null}{row.date} · {categoryLabel(row.category)}{row.notes ? ` · ${row.notes}` : ""}</small>
                    </div>
                    <strong className="money">{aed(row.amount)}</strong>
                    <div className="expense-actions">
                      <button type="button" aria-label={t.edit} title={t.edit} disabled={refreshingMove} onClick={() => edit(row)}><Pencil size={16} /></button>
                      <button className="move-expense" type="button" aria-label={moveText.title} title={moveText.title} disabled={saving || refreshingMove} onClick={() => openMove(row)}><ArrowRightLeft size={16} /></button>
                      <button className="danger" type="button" disabled={refreshingMove} aria-label={t.delete} title={t.delete} onClick={() => remove(row.kind || (mode === "general" ? "general" : "vehicle"), row.id)}><Trash2 size={16} /></button>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
      {moving ? (
        <MoveExpenseDialog
          expense={moving}
          vehicles={vehicles}
          onClose={() => setMoving(null)}
          onMoved={moved}
        />
      ) : null}
      {moveNotice ? <div className="saved-toast" role="status"><ArrowRightLeft size={18} /><span>{moveNotice}</span></div> : null}
      {photo ? (
        <div className="shot-view" role="dialog" aria-modal="true" aria-label={photo.title} onClick={() => setPhoto(null)}>
          <button className="shot-close" type="button" aria-label={t.cancel} onClick={() => setPhoto(null)}>×</button>
          {photo.pdf
            ? <iframe src={photo.src} title={photo.title} onClick={(event) => event.stopPropagation()} />
            : <img src={photo.src} alt={photo.title} onClick={(event) => event.stopPropagation()} />}
        </div>
      ) : null}
    </div>
  );
}
