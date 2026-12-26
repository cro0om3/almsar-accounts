"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DateField from "./DateField";
import { useI18n } from "./I18nProvider";
import { aed } from "../lib/money";
import { displayFromIso } from "../lib/dates";
import { allExpenses, categoryName, L, ledgerAccounts, vehicleName } from "../lib/financial-reports";
import { buildReport, EMPTY_FILTERS, periodText, REPORT_GROUPS, REPORTS } from "../lib/reports";

const INVOICE_STATUSES = [
  ["", "allStatuses"],
  ["draft", "draft"],
  ["invoice_sent", "sent"],
  ["partial", "partial"],
  ["payment_received", "paid"],
];

const PO_STATUSES = [
  ["", "allStatuses"],
  ["draft", "draft"],
  ["sent", "sent"],
  ["accepted", "accepted"],
];

function show(column, value) {
  if (value === "" || value == null) return "";
  if (column.kind === "money") return aed(value);
  return value;
}

export default function ReportsView({ data, settings }) {
  const { t } = useI18n();
  const router = useRouter();
  const [reportId, setReportId] = useState("");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [busy, setBusy] = useState(false);
  const meta = REPORTS[reportId];
  const report = useMemo(
    () => (meta ? buildReport(reportId, data, filters, t) : null),
    [meta, reportId, data, filters, t]
  );
  const accounts = useMemo(() => (meta?.account ? ledgerAccounts(data, t) : []), [meta, data, t]);
  const categories = useMemo(
    () => (meta?.category ? [...new Set(allExpenses(data, t).map((row) => row.category))].sort() : []),
    [meta, data, t]
  );
  const period = meta?.asOf
    ? (filters.to ? `${L(t, "As of", "حتى تاريخ")}: ${displayFromIso(filters.to) || filters.to}` : t.allDates)
    : periodText(filters, t);

  useEffect(() => {
    let last = Date.now();
    function refresh() {
      if (document.visibilityState !== "visible" || Date.now() - last < 1000) return;
      last = Date.now();
      router.refresh();
    }
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  function setFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  async function excel() {
    const { downloadReportExcel } = await import("../lib/report-export");
    await downloadReportExcel({
      id: reportId,
      title: t[meta.title],
      company: settings.companyName,
      period,
      report,
    });
  }

  async function pdf() {
    setBusy(true);
    try {
      const { downloadReportPdf } = await import("../lib/report-export");
      await downloadReportPdf({
        id: reportId,
        title: t[meta.title],
        period,
        report,
        settings,
      });
    } catch (error) {
      console.error(error);
      window.alert(t.pdfFailed);
    } finally {
      setBusy(false);
    }
  }

  if (!meta || !report) {
    return (
      <div className="reports-screen">
        <h1>{t.reports}</h1>
        <p className="reports-sub">{t.reportsLead}</p>
        {REPORT_GROUPS.map((group) => (
          <section key={group.label}>
            <div className="reports-group">{t[group.label]}</div>
            <div className="reports-grid">
              {group.reports.map((id) => (
                <button className="reports-card" type="button" key={id} onClick={() => { setReportId(id); router.refresh(); setFilters((current) => ({ ...EMPTY_FILTERS, from: current.from, to: current.to })); }}>
                  <h3>{t[REPORTS[id].title]}</h3>
                  <p>{t[REPORTS[id].desc]}</p>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  const statuses = meta.status === "invoice" ? INVOICE_STATUSES : meta.status === "po" ? PO_STATUSES : [];

  return (
    <div className="reports-screen reports-detail">
      <style>{"@media print { @page { size: A4 landscape; margin: 10mm; } }"}</style>
      <button className="reports-back" type="button" onClick={() => setReportId("")}>← {t.allReports}</button>
      <h1>{t[meta.title]}</h1>
      <p className="reports-sub">{t[meta.sub]}</p>
      <div className="reports-filters">
        {!meta.asOf ? <label>{t.fromDate}<DateField allowClear value={filters.from} onChange={(value) => setFilter("from", value)} /></label> : null}
        <label>{t.toDate}<DateField allowClear value={filters.to} onChange={(value) => setFilter("to", value)} /></label>
        {meta.customer ? (
          <label>{t.customer}
            <select value={filters.customerId} onChange={(event) => setFilter("customerId", event.target.value)}>
              <option value="">{t.allCustomers}</option>
              {data.customers.map((row) => <option key={row.id} value={row.id}>{row.company || row.name}</option>)}
            </select>
          </label>
        ) : null}
        {meta.vendor ? (
          <label>{t.vendor}
            <select value={filters.vendorId} onChange={(event) => setFilter("vendorId", event.target.value)}>
              <option value="">{t.allVendors}</option>
              {data.vendors.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
            </select>
          </label>
        ) : null}
        {meta.expense ? (
          <label>{L(t, "General / vehicle", "عام / المركبة")}
            <select value={filters.expenseSource || ""} onChange={(event) => setFilter("expenseSource", event.target.value)}>
              <option value="">{L(t, "All", "الكل")}</option>
              <option value="general">{L(t, "General expenses", "المصاريف العامة")}</option>
              <option value="vehicles">{L(t, "All vehicles", "جميع المركبات")}</option>
              {(data.vehicles || []).map((vehicle) => (
                <option key={vehicle.id} value={`vehicle:${vehicle.id}`}>{vehicleName(vehicle, t)}</option>
              ))}
            </select>
          </label>
        ) : null}
        {meta.category ? (
          <label>{t.category}
            <select value={filters.expenseCategory || ""} onChange={(event) => setFilter("expenseCategory", event.target.value)}>
              <option value="">{L(t, "All categories", "جميع التصنيفات")}</option>
              {categories.map((category) => <option key={category} value={category}>{categoryName(category, t)}</option>)}
            </select>
          </label>
        ) : null}
        {meta.account ? (
          <label>{L(t, "Account", "الحساب")}
            <select value={filters.account || ""} onChange={(event) => setFilter("account", event.target.value)}>
              <option value="">{L(t, "All accounts", "جميع الحسابات")}</option>
              {accounts.map((account) => <option key={account.key} value={account.key}>{account.name}</option>)}
            </select>
          </label>
        ) : null}
        {statuses.length ? (
          <label>{t.status}
            <select value={filters.status} onChange={(event) => setFilter("status", event.target.value)}>
              {statuses.map(([value, label]) => <option key={value || "all"} value={value}>{t[label]}</option>)}
            </select>
          </label>
        ) : null}
      </div>
      <div className="reports-actions">
        <button className="btn reports-pdf" type="button" onClick={pdf} disabled={busy}>{busy ? t.generatingPdf : "PDF"}</button>
        <button className="btn reports-excel" type="button" onClick={excel}>{t.exportExcel}</button>
        <button className="btn ghost" type="button" onClick={() => window.print()}>{t.print}</button>
        <button className="btn reports-reset" type="button" onClick={() => setFilters(EMPTY_FILTERS)}>{t.resetFilters}</button>
      </div>
      <div className="reports-kpis">
        {report.kpis.map((item) => (
          <article key={item.label}>
            <b>{item.money ? aed(item.value) : item.value}</b>
            <span>{item.label}</span>
          </article>
        ))}
      </div>
      {report.rows.length === 0 ? (
        <div className="reports-empty">
          <p>{t.noReportRows}</p>
          {reportId === "payments-received" ? (
            <p>
              {L(t, "Payments appear here after you save a receipt or record a received amount on an invoice.", "تظهر الدفعات هنا بعد حفظ سند قبض أو تسجيل مبلغ محصّل على فاتورة.")}{" "}
              <Link href="/receipts">{L(t, "Open receipts", "فتح سندات القبض")}</Link>
            </p>
          ) : null}
        </div>
      ) : (
        <div className="reports-table">
          <table>
            <thead>
              <tr>
                {report.columns.map((column) => (
                  <th key={column.label} className={column.kind === "text" ? "" : "num"}>{column.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row, index) => (
                <tr key={index}>
                  {row.map((value, cell) => (
                    <td key={report.columns[cell].label} className={report.columns[cell].kind === "text" ? "" : "num"}>{show(report.columns[cell], value)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
