import { customerTitle } from "./party";
import { displayFromIso } from "./dates";
import { isFleetVehicle } from "./vehicle-kind";

export function L(t, en, ar) {
  return t?.dir === "rtl" ? ar : en;
}

const n = (value) => Number(value) || 0;
const cents = (value) => Math.round(n(value) * 100);
const money = (value) => Math.round(value) / 100;
const day = (value) => String(value || "").slice(0, 10);
const dateText = (value) => displayFromIso(value) || day(value);
const col = (label, kind = "text") => ({ label, kind });
const sum = (rows, pick) => rows.reduce((total, row) => total + pick(row), 0);

export function inPeriod(value, filters) {
  const d = day(value);
  if (filters.from && d < filters.from) return false;
  if (filters.to && d > filters.to) return false;
  return true;
}

function before(value, filters) {
  return Boolean(filters.from && day(value) < filters.from);
}

function untilEnd(value, filters) {
  return !filters.to || day(value) <= filters.to;
}

export function isCancelled(status) {
  return ["cancelled", "canceled", "void"].includes(String(status || "").toLowerCase());
}

const CATEGORIES = {
  fuel: "catFuel",
  maintenance: "catMaintenance",
  insurance: "catInsurance",
  registration: "catRegistration",
  driver: "catDriver",
  purchase: "catPurchase",
  rent: "catRent",
  petty: "catPetty",
  office: "catOffice",
  other: "catOther",
};
const LEGACY = {
  Fuel: "fuel",
  Maintenance: "maintenance",
  Insurance: "insurance",
  Registration: "registration",
  "Driver Salary": "driver",
  Purchase: "purchase",
  Other: "other",
};

export function categoryKey(value) {
  return LEGACY[value] || value || "other";
}

export function categoryName(value, t) {
  const key = categoryKey(value);
  return t[CATEGORIES[key]] || key;
}

export function vehicleName(vehicle, t) {
  if (!vehicle) return t.vehicle;
  return [vehicle.vehicleNumber, vehicle.vehicleType].filter(Boolean).join(" · ") || t.vehicle;
}

function customerName(row, data, t) {
  const found = (data.customers || []).find((item) => item.id === row.customerId);
  return customerTitle(row) || customerTitle(found) || t.unknownParty;
}

export function allExpenses(data, t) {
  const vehicles = new Map((data.vehicles || []).map((v) => [v.id, v]));
  const general = (data.generalExpenses || []).map((row) => ({
    ...row,
    kind: "general",
    vehicleId: "",
    date: day(row.date || row.createdAt),
    source: L(t, "General expenses", "المصاريف العامة"),
    category: categoryKey(row.category),
  }));
  const vehicle = (data.vehicleTransactions || [])
    .filter((row) => row.transactionType === "expense")
    .map((row) => ({
      ...row,
      kind: "vehicle",
      date: day(row.date || (row.month ? `${String(row.month).slice(0, 7)}-01` : row.createdAt)),
      source: vehicleName(vehicles.get(row.vehicleId), t),
      category: categoryKey(row.category),
    }));
  return [...general, ...vehicle].sort((a, b) => b.date.localeCompare(a.date));
}

export function expenseDetailsReport(data, filters, t) {
  const list = allExpenses(data, t).filter((row) => {
    if (!inPeriod(row.date, filters)) return false;
    if (filters.expenseCategory && row.category !== filters.expenseCategory) return false;
    const source = filters.expenseSource || "";
    if (source === "general") return row.kind === "general";
    if (source === "vehicles") return row.kind === "vehicle";
    if (source.startsWith("vehicle:")) return row.kind === "vehicle" && row.vehicleId === source.slice(8);
    return true;
  });
  const total = (rows) => money(sum(rows, (row) => cents(row.amount)));
  return {
    columns: [
      col(t.date),
      col(t.description),
      col(L(t, "General / vehicle", "عام / المركبة")),
      col(t.category),
      col(t.notes),
      col(t.amount, "money"),
    ],
    rows: list.map((row) => [dateText(row.date), row.description || "", row.source, categoryName(row.category, t), row.notes || "", n(row.amount)]),
    kpis: [
      { label: L(t, "Number of expenses", "عدد المصاريف"), value: list.length },
      { label: L(t, "General expenses", "المصاريف العامة"), value: total(list.filter((r) => r.kind === "general")), money: true },
      { label: t.vehicleExpenses, value: total(list.filter((r) => r.kind === "vehicle")), money: true },
      { label: t.total, value: total(list), money: true },
    ],
  };
}

export function allPayments(data, t) {
  const invoices = new Map((data.invoices || []).map((row) => [row.id, row]));
  const allocated = new Map();
  const payments = [];
  const methods = {
    cash: t.methodCash,
    transfer: t.methodTransfer,
    cheque: t.methodCheque,
    card: t.methodCard,
  };

  function add(payment) {
    if (!cents(payment.amount)) return;
    payments.push(payment);
    if (payment.invoiceId) allocated.set(payment.invoiceId, (allocated.get(payment.invoiceId) || 0) + cents(payment.amount));
  }

  for (const receipt of data.receipts || []) {
    let lines = (receipt.allocations || []).filter((line) => cents(line.amount));
    if (!lines.length && receipt.invoiceId) {
      lines = [{ invoiceId: receipt.invoiceId, invoiceNumber: receipt.invoiceNumber || "", amount: receipt.amount }];
    }
    const base = {
      date: day(receipt.date || receipt.createdAt),
      reference: receipt.number || "",
      method: methods[receipt.method] || receipt.method || t.methodCash,
      note: receipt.reference || "",
    };
    let lineTotal = 0;
    for (const line of lines) {
      const invoice = invoices.get(line.invoiceId);
      lineTotal += cents(line.amount);
      add({
        ...base,
        invoiceId: line.invoiceId || "",
        invoiceNumber: invoice?.number || line.invoiceNumber || "",
        customerId: receipt.customerId || invoice?.customerId || "",
        customer: customerName({ customerId: receipt.customerId || invoice?.customerId }, data, t),
        amount: n(line.amount),
      });
    }
    const remainder = cents(receipt.amount) - lineTotal;
    if (remainder > 0) {
      add({
        ...base,
        invoiceId: "",
        invoiceNumber: "",
        customerId: receipt.customerId || "",
        customer: customerName(receipt, data, t),
        amount: money(remainder),
      });
    }
  }

  for (const invoice of data.invoices || []) {
    if (isCancelled(invoice.status)) continue;
    const remainder = cents(invoice.amountReceived) - (allocated.get(invoice.id) || 0);
    if (remainder > 0) {
      add({
        date: day(invoice.date || invoice.createdAt),
        reference: "",
        invoiceId: invoice.id,
        invoiceNumber: invoice.number || invoice.id,
        customerId: invoice.customerId || "",
        customer: customerName(invoice, data, t),
        method: L(t, "Recorded on invoice", "مسجّل على الفاتورة"),
        note: "",
        amount: money(remainder),
      });
    }
  }
  return payments.sort((a, b) => b.date.localeCompare(a.date));
}

export function paymentsReport(data, filters, t) {
  const list = allPayments(data, t).filter((row) =>
    inPeriod(row.date, filters) && (!filters.customerId || row.customerId === filters.customerId)
  );
  return {
    columns: [
      col(t.date),
      col(L(t, "Receipt", "سند القبض")),
      col(t.invoices),
      col(t.customer),
      col(L(t, "Payment method", "طريقة الدفع")),
      col(L(t, "Reference", "المرجع")),
      col(t.received, "money"),
    ],
    rows: list.map((row) => [dateText(row.date), row.reference, row.invoiceNumber, row.customer, row.method, row.note, row.amount]),
    kpis: [
      { label: t.paymentsReceived, value: list.length },
      { label: t.received, value: money(sum(list, (row) => cents(row.amount))), money: true },
    ],
  };
}

function payrollDate(row) {
  const month = String(row.month || "");
  if (/^\d{4}-\d{2}/.test(month)) return `${month.slice(0, 7)}-01`;
  if (row.year && month) return `${row.year}-${month.padStart(2, "0")}-01`;
  return day(row.createdAt);
}

function otherIncome(data) {
  const invoices = new Set((data.invoices || []).map((row) => row.id));
  return (data.vehicleTransactions || []).filter((row) =>
    row.transactionType !== "expense" && !(row.invoiceId && invoices.has(row.invoiceId))
  );
}

function transactionDate(row) {
  return day(row.date || (row.month ? `${String(row.month).slice(0, 7)}-01` : row.createdAt));
}

function buildJournal(data, t) {
  const accounts = new Map();
  const lines = [];
  function account(key, type, en, ar) {
    if (!accounts.has(key)) accounts.set(key, { key, type, name: L(t, en, ar) });
    return key;
  }
  account("cash", "asset", "Cash and bank", "النقد والبنك");
  account("receivable", "asset", "Accounts receivable", "ذمم العملاء");
  account("vehicles", "asset", "Vehicles", "المركبات");
  account("vat", "liability", "Output VAT", "ضريبة المخرجات");
  account("payrollPayable", "liability", "Payroll payable", "رواتب مستحقة");
  account("advances", "liability", "Unallocated customer payments", "دفعات عملاء غير مخصصة");
  account("capital", "equity", "Opening capital", "رأس المال الافتتاحي");
  account("sales", "income", "Sales", "المبيعات");
  account("otherIncome", "income", "Other vehicle income", "إيرادات المركبات الأخرى");
  account("payroll", "expense", "Payroll", "الرواتب");

  function post(date, reference, description, entries) {
    for (const [key, value] of entries) {
      if (!value) continue;
      lines.push({
        date: day(date),
        reference: reference || "",
        description: description || "",
        account: key,
        counterpart: entries.find(([other]) => other !== key)?.[0] || "",
        debit: value > 0 ? value : 0,
        credit: value < 0 ? -value : 0,
        order: lines.length,
      });
    }
  }

  const invoices = new Map((data.invoices || []).map((row) => [row.id, row]));
  for (const invoice of data.invoices || []) {
    if (isCancelled(invoice.status)) continue;
    const total = cents(invoice.total);
    const tax = cents(invoice.tax);
    post(invoice.date || invoice.createdAt, invoice.number || invoice.id, customerName(invoice, data, t), [
      ["receivable", total],
      ["sales", -(total - tax)],
      ["vat", -tax],
    ]);
  }

  for (const payment of allPayments(data, t)) {
    const invoice = invoices.get(payment.invoiceId);
    const linked = invoice && !isCancelled(invoice.status);
    post(payment.date, payment.reference || payment.invoiceNumber, payment.customer, [
      ["cash", cents(payment.amount)],
      [linked ? "receivable" : "advances", -cents(payment.amount)],
    ]);
  }

  const vehicles = new Map((data.vehicles || []).map((v) => [v.id, v]));
  for (const row of otherIncome(data)) {
    post(transactionDate(row), "", row.description || vehicleName(vehicles.get(row.vehicleId), t), [
      ["cash", cents(row.amount)],
      ["otherIncome", -cents(row.amount)],
    ]);
  }

  for (const expense of allExpenses(data, t)) {
    const key = `expense:${expense.category}`;
    const label = categoryName(expense.category, t);
    account(key, "expense", label, label);
    post(expense.date, "", [expense.description, expense.source].filter(Boolean).join(" — "), [
      [key, cents(expense.amount)],
      ["cash", -cents(expense.amount)],
    ]);
  }

  for (const slip of data.payslips || []) {
    const status = String(slip.status || "").toLowerCase();
    if (status !== "paid" && status !== "processed") continue;
    const amount = cents(slip.netPay);
    const date = payrollDate(slip);
    const description = `${L(t, "Payroll", "راتب")} — ${slip.employeeName || t.unknownParty}`;
    post(date, String(slip.month || ""), description, [
      ["payroll", amount],
      ["payrollPayable", -amount],
    ]);
    if (status === "paid") {
      post(date, String(slip.month || ""), description, [
        ["payrollPayable", amount],
        ["cash", -amount],
      ]);
    }
  }

  for (const vehicle of data.vehicles || []) {
    const value = cents(vehicle.purchasePrice) || cents(vehicle.currentValue);
    if (!value) continue;
    post(vehicle.purchaseDate || vehicle.createdAt, "", vehicleName(vehicle, t), [
      ["vehicles", value],
      ["capital", -value],
    ]);
  }

  lines.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
  return { accounts, lines };
}

function balances(lines) {
  const result = new Map();
  for (const line of lines) {
    const current = result.get(line.account) || { debit: 0, credit: 0 };
    current.debit += line.debit;
    current.credit += line.credit;
    result.set(line.account, current);
  }
  return result;
}

function net(map, key) {
  const row = map.get(key);
  return row ? row.debit - row.credit : 0;
}

function debitNormal(account) {
  return account.type === "asset" || account.type === "expense";
}

function profitAndLoss(data, filters, t) {
  const { accounts, lines } = buildJournal(data, t);
  const map = balances(lines.filter((line) => inPeriod(line.date, filters)));
  const rows = [];
  let income = 0;
  let expenses = 0;
  for (const account of accounts.values()) {
    if (account.type !== "income" || !map.has(account.key)) continue;
    const value = -net(map, account.key);
    income += value;
    rows.push([L(t, "Income", "الإيرادات"), account.name, money(value)]);
  }
  for (const account of accounts.values()) {
    if (account.type !== "expense" || !map.has(account.key)) continue;
    const value = net(map, account.key);
    expenses += value;
    rows.push([L(t, "Expenses", "المصاريف"), account.name, money(-value)]);
  }
  if (rows.length) {
    rows.push([L(t, "Total", "الإجمالي"), L(t, "Total income", "إجمالي الإيرادات"), money(income)]);
    rows.push([L(t, "Total", "الإجمالي"), L(t, "Total expenses", "إجمالي المصاريف"), money(-expenses)]);
    rows.push([L(t, "Result", "النتيجة"), L(t, "Net profit / (loss)", "صافي الربح / (الخسارة)"), money(income - expenses)]);
  }
  return {
    columns: [col(t.rowType), col(L(t, "Account", "الحساب")), col(t.amount, "money")],
    rows,
    kpis: [
      { label: L(t, "Income excluding VAT", "الإيرادات بدون الضريبة"), value: money(income), money: true },
      { label: t.expensesMenu, value: money(expenses), money: true },
      { label: L(t, "Net profit / (loss)", "صافي الربح / (الخسارة)"), value: money(income - expenses), money: true },
    ],
  };
}

function balanceSheet(data, filters, t) {
  const { accounts, lines } = buildJournal(data, t);
  const map = balances(lines.filter((line) => untilEnd(line.date, filters)));
  const assets = [];
  const liabilities = [];
  const equity = [];
  let assetTotal = 0;
  let liabilityTotal = 0;
  let equityTotal = 0;
  let profit = 0;
  for (const account of accounts.values()) {
    const value = net(map, account.key);
    if (!value) continue;
    if (account.type === "asset") {
      assets.push([L(t, "Assets", "الأصول"), account.name, money(value)]);
      assetTotal += value;
    } else if (account.type === "liability") {
      liabilities.push([L(t, "Liabilities", "الالتزامات"), account.name, money(-value)]);
      liabilityTotal -= value;
    } else if (account.type === "equity") {
      equity.push([L(t, "Equity", "حقوق الملكية"), account.name, money(-value)]);
      equityTotal -= value;
    } else {
      profit -= value;
    }
  }
  if (map.size) {
    equity.push([L(t, "Equity", "حقوق الملكية"), L(t, "Accumulated profit / (loss)", "الأرباح المتراكمة / (الخسائر)"), money(profit)]);
    equityTotal += profit;
  }
  const rows = map.size ? [
    ...assets,
    [L(t, "Assets", "الأصول"), L(t, "Total assets", "إجمالي الأصول"), money(assetTotal)],
    ...liabilities,
    [L(t, "Liabilities", "الالتزامات"), L(t, "Total liabilities", "إجمالي الالتزامات"), money(liabilityTotal)],
    ...equity,
    [L(t, "Total", "الإجمالي"), L(t, "Total liabilities and equity", "إجمالي الالتزامات وحقوق الملكية"), money(liabilityTotal + equityTotal)],
  ] : [];
  return {
    columns: [col(t.rowType), col(L(t, "Account", "الحساب")), col(t.amount, "money")],
    rows,
    kpis: [
      { label: L(t, "Total assets", "إجمالي الأصول"), value: money(assetTotal), money: true },
      { label: L(t, "Total liabilities", "إجمالي الالتزامات"), value: money(liabilityTotal), money: true },
      { label: L(t, "Equity", "حقوق الملكية"), value: money(equityTotal), money: true },
    ],
  };
}

function cashFlow(data, filters, t) {
  const { accounts, lines } = buildJournal(data, t);
  let opening = 0;
  let running = 0;
  const cash = lines.filter((line) => line.account === "cash");
  opening = sum(cash.filter((line) => before(line.date, filters)), (line) => line.debit - line.credit);
  running = opening;

  const groups = new Map();
  for (const line of cash) {
    if (!inPeriod(line.date, filters)) continue;
    const key = line.counterpart === "payrollPayable" ? "payroll" : line.counterpart || "other";
    const current = groups.get(key) || { inflow: 0, outflow: 0 };
    current.inflow += line.debit;
    current.outflow += line.credit;
    groups.set(key, current);
  }

  const rows = [];
  let inflow = 0;
  let outflow = 0;
  if (cash.some((line) => untilEnd(line.date, filters))) {
    rows.push([L(t, "Opening balance", "الرصيد الافتتاحي"), "", "", money(opening)]);
    for (const [key, value] of groups) {
      inflow += value.inflow;
      outflow += value.outflow;
      running += value.inflow - value.outflow;
      const name = key === "receivable" || key === "advances"
        ? (key === "receivable" ? L(t, "Customer payments", "تحصيلات العملاء") : accounts.get(key).name)
        : accounts.get(key)?.name || key;
      rows.push([name, money(value.inflow), money(value.outflow), money(running)]);
    }
    rows.push([L(t, "Closing balance", "الرصيد الختامي"), money(inflow), money(outflow), money(opening + inflow - outflow)]);
  }
  return {
    columns: [
      col(t.description),
      col(L(t, "Cash in", "المقبوضات"), "money"),
      col(L(t, "Cash out", "المدفوعات"), "money"),
      col(t.balance, "money"),
    ],
    rows,
    kpis: [
      { label: L(t, "Cash in", "المقبوضات"), value: money(inflow), money: true },
      { label: L(t, "Cash out", "المدفوعات"), value: money(outflow), money: true },
      { label: L(t, "Net cash flow", "صافي التدفق النقدي"), value: money(inflow - outflow), money: true },
      { label: L(t, "Closing balance", "الرصيد الختامي"), value: money(opening + inflow - outflow), money: true },
    ],
  };
}

export function ledgerAccounts(data, t) {
  const { accounts, lines } = buildJournal(data, t);
  const used = new Set(lines.map((line) => line.account));
  return [...accounts.values()].filter((account) => used.has(account.key));
}

function generalLedger(data, filters, t) {
  const { accounts, lines } = buildJournal(data, t);
  const rows = [];
  let debit = 0;
  let credit = 0;
  for (const account of accounts.values()) {
    if (filters.account && filters.account !== account.key) continue;
    const entries = lines.filter((line) => line.account === account.key);
    const openingNet = sum(entries.filter((line) => before(line.date, filters)), (line) => line.debit - line.credit);
    const sign = debitNormal(account) ? 1 : -1;
    let running = openingNet * sign;
    const selected = entries.filter((line) => inPeriod(line.date, filters));
    if (!selected.length && !openingNet) continue;
    if (filters.from) {
      rows.push([dateText(filters.from), "", account.name, L(t, "Opening balance", "الرصيد الافتتاحي"), "", "", money(running)]);
    }
    for (const line of selected) {
      debit += line.debit;
      credit += line.credit;
      running += (line.debit - line.credit) * sign;
      rows.push([dateText(line.date), line.reference, account.name, line.description, money(line.debit), money(line.credit), money(running)]);
    }
    rows.push(["", "", account.name, L(t, "Closing balance", "الرصيد الختامي"), "", "", money(running)]);
  }
  return {
    columns: [
      col(t.date),
      col(L(t, "Reference", "المرجع")),
      col(L(t, "Account", "الحساب")),
      col(t.description),
      col(L(t, "Debit", "مدين"), "money"),
      col(L(t, "Credit", "دائن"), "money"),
      col(t.balance, "money"),
    ],
    rows,
    kpis: [
      { label: L(t, "Total debit", "إجمالي المدين"), value: money(debit), money: true },
      { label: L(t, "Total credit", "إجمالي الدائن"), value: money(credit), money: true },
    ],
  };
}

function trialBalance(data, filters, t) {
  const { accounts, lines } = buildJournal(data, t);
  const map = balances(lines.filter((line) => untilEnd(line.date, filters)));
  const rows = [];
  let debit = 0;
  let credit = 0;
  for (const account of accounts.values()) {
    const entry = map.get(account.key);
    if (!entry) continue;
    const value = entry.debit - entry.credit;
    const d = value > 0 ? value : 0;
    const c = value < 0 ? -value : 0;
    debit += d;
    credit += c;
    rows.push([account.name, money(entry.debit), money(entry.credit), money(d), money(c)]);
  }
  if (rows.length) {
    rows.push([
      t.total,
      money(sum([...map.values()], (r) => r.debit)),
      money(sum([...map.values()], (r) => r.credit)),
      money(debit),
      money(credit),
    ]);
  }
  return {
    columns: [
      col(L(t, "Account", "الحساب")),
      col(L(t, "Debit movements", "حركة المدين"), "money"),
      col(L(t, "Credit movements", "حركة الدائن"), "money"),
      col(L(t, "Debit balance", "رصيد مدين"), "money"),
      col(L(t, "Credit balance", "رصيد دائن"), "money"),
    ],
    rows,
    kpis: [
      { label: L(t, "Debit balance", "رصيد مدين"), value: money(debit), money: true },
      { label: L(t, "Credit balance", "رصيد دائن"), value: money(credit), money: true },
      { label: L(t, "Difference", "الفرق"), value: money(debit - credit), money: true },
    ],
  };
}

function vehicleCosts(data, filters, t) {
  const vehicles = data.vehicles || [];
  const groups = new Map();
  const byNumber = new Map();

  function group(key, name) {
    if (!groups.has(key)) groups.set(key, { key, name, income: 0, expenses: 0, count: 0 });
    return groups.get(key);
  }
  for (const vehicle of vehicles) {
    if (isFleetVehicle(vehicle)) group(`vehicle:${vehicle.id}`, vehicleName(vehicle, t));
    if (vehicle.vehicleNumber) byNumber.set(String(vehicle.vehicleNumber).trim().toLowerCase(), vehicle);
  }
  const vehicleById = new Map(vehicles.map((v) => [v.id, v]));
  const forVehicle = (id) => group(`vehicle:${id}`, vehicleName(vehicleById.get(id), t));
  const general = () => group("general", L(t, "General expenses", "المصاريف العامة"));
  const unassigned = () => group("unassigned", L(t, "Income not assigned to a vehicle", "إيرادات غير مرتبطة بمركبة"));

  const items = new Map();
  for (const item of data.invoiceItems || []) {
    if (!items.has(item.invoiceId)) items.set(item.invoiceId, []);
    items.get(item.invoiceId).push(item);
  }

  for (const invoice of data.invoices || []) {
    if (isCancelled(invoice.status) || !inPeriod(invoice.date || invoice.createdAt, filters)) continue;
    const income = cents(invoice.total) - cents(invoice.tax);
    const list = items.get(invoice.id) || [];
    if (!list.length) {
      unassigned().income += income;
      continue;
    }
    let weights = list.map((item) => Math.max(0, n(item.grossAmount) || n(item.quantity) * n(item.unitPrice) || n(item.lineTotal) || n(item.total)));
    if (!sum(weights, (w) => w)) weights = list.map(() => 1);
    const weight = sum(weights, (w) => w);
    let allocated = 0;
    list.forEach((item, index) => {
      const share = index === list.length - 1 ? income - allocated : Math.round(income * weights[index] / weight);
      allocated += share;
      const number = String(item.vehicleNumber || "").trim();
      const vehicle = byNumber.get(number.toLowerCase());
      const target = vehicle ? forVehicle(vehicle.id) : number ? group(`number:${number}`, number) : unassigned();
      target.income += share;
    });
  }

  for (const row of otherIncome(data)) {
    if (!inPeriod(transactionDate(row), filters)) continue;
    const target = row.vehicleId ? forVehicle(row.vehicleId) : unassigned();
    target.income += cents(row.amount);
  }
  for (const expense of allExpenses(data, t)) {
    if (!inPeriod(expense.date, filters)) continue;
    const target = expense.kind === "general" ? general() : forVehicle(expense.vehicleId);
    target.expenses += cents(expense.amount);
    target.count += 1;
  }
  for (const slip of data.payslips || []) {
    const status = String(slip.status || "").toLowerCase();
    if ((status !== "paid" && status !== "processed") || !inPeriod(payrollDate(slip), filters)) continue;
    const target = group("payroll", L(t, "Payroll", "الرواتب"));
    target.expenses += cents(slip.netPay);
    target.count += 1;
  }

  let list = [...groups.values()].filter((row) => row.income || row.expenses || row.count);
  if (filters.expenseSource) {
    const source = filters.expenseSource;
    list = list.filter((row) => source === "vehicles" ? row.key.startsWith("vehicle:") || row.key.startsWith("number:") : row.key === source);
  }
  const income = sum(list, (r) => r.income);
  const expenses = sum(list, (r) => r.expenses);
  return {
    columns: [
      col(L(t, "Vehicle / cost center", "المركبة / مركز التكلفة")),
      col(L(t, "Number of expenses", "عدد المصاريف"), "number"),
      col(L(t, "Income excluding VAT", "الإيرادات بدون الضريبة"), "money"),
      col(t.expensesMenu, "money"),
      col(L(t, "Profit / (loss)", "الربح / (الخسارة)"), "money"),
    ],
    rows: list.map((row) => [row.name, row.count, money(row.income), money(row.expenses), money(row.income - row.expenses)]),
    kpis: [
      { label: L(t, "Income excluding VAT", "الإيرادات بدون الضريبة"), value: money(income), money: true },
      { label: t.expensesMenu, value: money(expenses), money: true },
      { label: L(t, "Profit / (loss)", "الربح / (الخسارة)"), value: money(income - expenses), money: true },
    ],
  };
}

export function financialReport(id, data, filters, t) {
  if (id === "profit-loss") return profitAndLoss(data, filters, t);
  if (id === "balance-sheet") return balanceSheet(data, filters, t);
  if (id === "cash-flow") return cashFlow(data, filters, t);
  if (id === "general-ledger") return generalLedger(data, filters, t);
  if (id === "trial-balance") return trialBalance(data, filters, t);
  if (id === "project-cost") return vehicleCosts(data, filters, t);
  return null;
}
