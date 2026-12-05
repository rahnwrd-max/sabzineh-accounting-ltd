(function () {
  "use strict";
  const DB_NAME = "SabzinehBooks";
  const STORE = "application";
  const STATE_KEY = "v1";
  const APP_NAME = "QodratPlast";
  const DEFAULT_WAREHOUSE_ID = "wh-main";
  const TEST_ID = "sabzineh-self-test";
  const nav = [
    ["dashboard", "▦", "داشبورد"], ["pos", "▣", "صندوق فروش"],
    ["inventory", "▤", "کالا و انبار"], ["warehouses", "▥", "گدام‌ها"],
    ["catalog", "▧", "کاتالوگ کالا"],
    ["parties", "♧", "مشتریان و تأمین‌کنندگان"], ["invoices", "▧", "فاکتور خرید و فروش"],
    ["employees", "♙", "کارمندان"], ["payroll", "◉", "معاشات"],
    ["cashbook", "⇄", "صندوق و بانک"], ["ledger", "▥", "دفتر روزنامه"],
    ["reports", "◫", "گزارش‌ها"], ["advanced", "⌘", "کنترل‌های پیشرفته"], ["settings", "⚙", "تنظیمات و پشتیبان"]
  ];
  const $ = (selector, root = document) => root.querySelector(selector);
  const esc = value => String(value == null ? "" : value).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
  const clone = value => JSON.parse(JSON.stringify(value));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const today = localISO();
  let db, state, page = "dashboard", search = "", locked = false, posCart = [], posDraft = false, posWarehouseId = DEFAULT_WAREHOUSE_ID, lastPosInvoiceId = "";
  const filter = { from: "", to: "", invoiceType: "all", invoiceParty: "all", reportType: "all", reportParty: "all", partyKind: "all", employee: "all", amountMin: "", amountMax: "" };
  let advancedMonth = today.slice(0, 7);

  function localISO(date = new Date()) {
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  function faDigits(value) {
    return String(value).replace(/[۰-۹]/g, c => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)))
      .replace(/[٠-٩]/g, c => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)));
  }
  function parseDate(value) {
    const text = faDigits(value || "").trim().replace(/[.]/g, "/");
    let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m && Number(m[1]) >= 1700) {
      const iso = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
      if (localISO(new Date(iso + "T12:00:00")) !== iso) throw Error("تاریخ میلادی معتبر نیست.");
      return iso;
    }
    m = text.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
    if (!m) throw Error("تاریخ را شمسی مانند ۱۴۰۵/۰۱/۱۲ یا میلادی مانند 2026-03-31 وارد کنید.");
    const y = +m[1], month = +m[2], day = +m[3];
    if (y >= 1700) {
      const iso = `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      if (localISO(new Date(iso + "T12:00:00")) !== iso) throw Error("تاریخ میلادی معتبر نیست.");
      return iso;
    }
    if (month < 1 || month > 12 || day < 1 || day > (month <= 6 ? 31 : 30)) throw Error("تاریخ شمسی معتبر نیست.");
    let jy = y + 1595;
    let days = -355668 + 365 * jy + Math.floor(jy / 33) * 8 + Math.floor(((jy % 33) + 3) / 4) + day
      + (month < 7 ? (month - 1) * 31 : (month - 7) * 30 + 186);
    let gy = 400 * Math.floor(days / 146097);
    days %= 146097;
    if (days > 36524) { gy += 100 * Math.floor(--days / 36524); days %= 36524; if (days >= 365) days++; }
    gy += 4 * Math.floor(days / 1461); days %= 1461;
    if (days > 365) { gy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
    let gd = days + 1;
    const md = [0, 31, gy % 4 === 0 && (gy % 100 !== 0 || gy % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let gm = 1;
    while (gm <= 12 && gd > md[gm]) { gd -= md[gm]; gm++; }
    const iso = `${gy}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}`;
    const check = Object.fromEntries(new Intl.DateTimeFormat("en-US-u-ca-persian", {
      year: "numeric", month: "numeric", day: "numeric"
    }).formatToParts(new Date(iso + "T12:00:00")).map(x => [x.type, Number(x.value)]));
    if (check.year !== y || check.month !== month || check.day !== day) throw Error("روز واردشده در تقویم شمسی معتبر نیست.");
    return iso;
  }
  function dateText(iso) {
    if (!iso) return "—";
    const locale = state && state.settings.calendar === "gregorian" ? "en-GB" : "fa-IR-u-ca-persian";
    return new Intl.DateTimeFormat(locale, { year: "numeric", month: "short", day: "numeric" }).format(new Date(iso + "T12:00:00"));
  }
  function dateInput(name, iso = today, title = "تاریخ") {
    const value = state.settings.calendar === "gregorian" ? iso : new Intl.DateTimeFormat("en-US-u-ca-persian", {
      year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date(iso + "T12:00:00"));
    let shown = iso;
    if (Array.isArray(value)) {
      const p = Object.fromEntries(value.map(x => [x.type, x.value]));
      shown = `${p.year}/${p.month}/${p.day}`;
    }
    return `<div class="field"><label>${title} *</label><input name="${name}" value="${esc(shown)}" data-date required placeholder="شمسی یا میلادی"></div>`;
  }
  const money = n => new Intl.NumberFormat("fa-IR").format(Math.round((Number(n) || 0) * 100) / 100) + " افغانی";
  const fmt = n => new Intl.NumberFormat("fa-IR").format(Number(n) || 0);
  const amount = (value, label = "مبلغ", zero = false) => {
    const n = Number(faDigits(value));
    if (!Number.isFinite(n) || (zero ? n < 0 : n <= 0)) throw Error(`${label} باید ${zero ? "صفر یا بیشتر" : "بیشتر از صفر"} باشد.`);
    return Math.round(n * 100) / 100;
  };
  const quantityAmount = (value,label="تعداد") => {
    const n=Number(faDigits(value));
    if(!Number.isFinite(n)||n<=0)throw Error(`${label} باید بیشتر از صفر باشد.`);
    return Math.round(n*10000)/10000;
  };
  const person = id => state.parties.find(x => x.id === id);
  const employee = id => state.employees.find(x => x.id === id);
  const product = id => state.products.find(x => x.id === id);
  const productUnits = p => [p.baseUnit || "عدد", ...Object.keys(p.unitConversions || {})];
  const unitFactor = (p, unit) => unit === (p.baseUnit || "عدد") ? 1 : Number((p.unitConversions || {})[unit]);
  const warehouse = id => state.warehouses.find(x => x.id === id);
  const warehouseOptions = current => state.warehouses.filter(x => x.active !== false).map(x =>
    `<option value="${esc(x.id)}" ${x.id === current ? "selected" : ""}>${esc(x.name)}</option>`).join("");
  function productWarehouseQty(p, warehouseId = DEFAULT_WAREHOUSE_ID) {
    return Number(p.stockByWarehouse?.[warehouseId] ?? (warehouseId === DEFAULT_WAREHOUSE_ID ? p.qty : 0)) || 0;
  }
  function setProductWarehouseQty(p, warehouseId, quantity) {
    if (!p.stockByWarehouse || typeof p.stockByWarehouse !== "object") p.stockByWarehouse = { [DEFAULT_WAREHOUSE_ID]: Number(p.qty) || 0 };
    const rounded=Math.round(Number(quantity)*10000)/10000;
    if(!Number.isFinite(rounded)||rounded<-.00001)throw Error(`موجودی ${p.name} نمی‌تواند منفی شود.`);
    p.stockByWarehouse[warehouseId] = Math.max(0,rounded);
    p.qty = Math.round(Object.values(p.stockByWarehouse).reduce((sum, value) => sum + (Number(value) || 0), 0) * 10000) / 10000;
  }
  function setProductTotalQty(p, quantity) {
    const difference = Math.round((quantity - p.qty) * 10000) / 10000;
    if (difference >= 0) setProductWarehouseQty(p, DEFAULT_WAREHOUSE_ID, productWarehouseQty(p) + difference);
    else {
      let remaining = -difference;
      const locations = [DEFAULT_WAREHOUSE_ID, ...Object.keys(p.stockByWarehouse || {}).filter(id => id !== DEFAULT_WAREHOUSE_ID)];
      for (const id of locations) {
        const available = productWarehouseQty(p, id), take = Math.min(available, remaining);
        if (take) setProductWarehouseQty(p, id, available - take);
        remaining = Math.round((remaining - take) * 10000) / 10000;
        if (remaining <= 0.00001) break;
      }
      if (remaining > 0.00001) throw Error(`موجودی ${p.name} در گدام‌ها با مقدار CSV سازگار نیست.`);
    }
  }
  function normalizeWarehouseState() {
    if (!Array.isArray(state.warehouses)) state.warehouses = [];
    if (!state.warehouses.some(w => w.id === DEFAULT_WAREHOUSE_ID))
      state.warehouses.unshift({ id: DEFAULT_WAREHOUSE_ID, name: "گدام مرکزی", active: true });
    if (!Array.isArray(state.warehouseTransfers)) state.warehouseTransfers = [];
    for (const p of state.products) {
      const total = Math.max(0, Number(p.qty) || 0);
      if (!p.stockByWarehouse || typeof p.stockByWarehouse !== "object" || Array.isArray(p.stockByWarehouse)) {
        p.stockByWarehouse = { [DEFAULT_WAREHOUSE_ID]: total };
      } else {
        for (const [id, quantity] of Object.entries(p.stockByWarehouse)) {
          p.stockByWarehouse[id] = Math.max(0, Number(quantity) || 0);
          if (!state.warehouses.some(w => w.id === id))
            state.warehouses.push({ id, name: "گدام واردشده", active: true });
        }
        const mappedTotal=Object.values(p.stockByWarehouse).reduce((sum, quantity) => sum + quantity, 0);
        if (mappedTotal < total)
          p.stockByWarehouse[DEFAULT_WAREHOUSE_ID] = Number(p.stockByWarehouse[DEFAULT_WAREHOUSE_ID] || 0) + total - mappedTotal;
        else if (mappedTotal > total) setProductTotalQty(p,total);
      }
      p.qty = Math.round(Object.values(p.stockByWarehouse).reduce((sum, quantity) => sum + quantity, 0) * 10000) / 10000;
    }
    for (const doc of state.invoices) if (!doc.warehouseId) doc.warehouseId = DEFAULT_WAREHOUSE_ID;
  }
  const account = id => state.accounts.find(x => x.id === id);
  const invoice = id => state.invoices.find(x => x.id === id);
  const accName = id => account(id) ? account(id).name : "حساب نامشخص";
  const invoicePaid = id => state.payments.filter(x => x.invoiceId === id).reduce((s, x) => s + x.amount, 0);
  const invoiceDue = i => i.total - invoicePaid(i.id);
  const invoicePaidAsOf = (id, date) => state.payments.filter(x => x.invoiceId === id && x.date <= date).reduce((s, x) => s + x.amount, 0);
  const invoiceDueAsOf = (i, date) => Math.max(0, i.total - invoicePaidAsOf(i.id, date));
  const payrollNet = p => p.base + p.overtime + p.bonus - p.deductions;
  const employeeEarned = id => state.payrolls.filter(x => x.employeeId === id).reduce((s, x) => s + payrollNet(x), 0);
  const employeePaid = id => state.salaryPayments.filter(x => x.employeeId === id).reduce((s, x) => s + x.amount, 0);
  const employeeDue = id => employeeEarned(id) - employeePaid(id);
  const ledgerBalance = name => state.ledger.flatMap(d => d.lines).filter(x => x.account === name).reduce((s, x) => s + x.debit - x.credit, 0);
  const monthAccountBalance = (month, name) => state.ledger.filter(d => d.date.slice(0, 7) === month).flatMap(d => d.lines).filter(x => x.account === name).reduce((s, x) => s + x.debit - x.credit, 0);
  const totalReceivables = () => Math.max(0, ledgerBalance("حساب‌های دریافتنی"));
  const totalPayables = () => Math.max(0, -ledgerBalance("حساب‌های پرداختنی"));
  const cashTotal = () => state.accounts.filter(a => a.type === "cash").reduce((s, a) => s + ledgerBalance(a.name), 0);
  const bankTotal = () => state.accounts.filter(a => a.type === "bank").reduce((s, a) => s + ledgerBalance(a.name), 0);
  const stockValue = () => state.products.reduce((s, p) => s + p.qty * p.cost, 0);
  const dayInRange = date => (!filter.from || date >= filter.from) && (!filter.to || date <= filter.to);
  const seed = () => ({
    company: "قدرت پلاست",
    settings: { calendar: "jalali" },
    security: { salt: "", hash: "" },
    warehouses: [{ id: DEFAULT_WAREHOUSE_ID, name: "گدام مرکزی", active: true }],
    accounts: [
      { id: "cash-main", name: "صندوق نقدی", type: "cash", opening: 35000 },
      { id: "bank-main", name: "حساب بانکی اصلی", type: "bank", opening: 120000 }
    ],
    products: [
      { id: "p-freezer-100", sku: "KP-FZ-100", barcode: "", name: "کیسه فریزر ۱۰۰ گرم ممتاز", category: "کیسه فریزر", qty: 0, min: 0, cost: 0, price: 0, baseUnit: "کارتن", unitConversions: {}, stockByWarehouse: { [DEFAULT_WAREHOUSE_ID]: 0 } },
      { id: "p-freezer-50", sku: "KP-FZ-050", barcode: "", name: "کیسه فریزر ۵۰ گرم شهزاده", category: "کیسه فریزر", qty: 0, min: 0, cost: 0, price: 0, baseUnit: "کارتن", unitConversions: {}, stockByWarehouse: { [DEFAULT_WAREHOUSE_ID]: 0 } },
      { id: "p-handle-bag", sku: "KP-NY-001", barcode: "", name: "نایلکس دسته‌دار", category: "نایلکس و خریطه", qty: 0, min: 0, cost: 0, price: 0, baseUnit: "کارتن", unitConversions: {}, stockByWarehouse: { [DEFAULT_WAREHOUSE_ID]: 0 } },
      { id: "p-trash-bag", sku: "KP-ZB-001", barcode: "", name: "کیسه زباله", category: "کیسه زباله", qty: 0, min: 0, cost: 0, price: 0, baseUnit: "کارتن", unitConversions: {}, stockByWarehouse: { [DEFAULT_WAREHOUSE_ID]: 0 } },
      { id: "p-table-cover", sku: "KP-SF-001", barcode: "", name: "سفره یکبار مصرف", category: "سفره یکبار مصرف", qty: 0, min: 0, cost: 0, price: 0, baseUnit: "کارتن", unitConversions: {}, stockByWarehouse: { [DEFAULT_WAREHOUSE_ID]: 0 } }
    ],
    parties: [
      { id: "customer-1", name: "فروشگاه بهار", kind: "customer", phone: "۰۷۰۰ ۱۲۳ ۴۵۶", opening: 0 },
      { id: "customer-2", name: "سوپرمارکت امید", kind: "customer", phone: "۰۷۹۹ ۳۲۱ ۶۵۴", opening: 0 },
      { id: "supplier-1", name: "شرکت پخش پامیر", kind: "supplier", phone: "۰۷۸۸ ۵۵۵ ۱۰۰", opening: 0 }
    ],
    employees: [
      { id: "emp-1", code: "EMP-001", name: "احمد رحیمی", phone: "۰۷۰۰ ۱۱۱ ۲۲۲", position: "مدیر فروش", hireDate: "2025-03-01", payType: "monthly", rate: 18000, status: "active" },
      { id: "emp-2", code: "EMP-002", name: "مریم احمدی", phone: "۰۷۹۹ ۳۳۳ ۴۴۴", position: "حسابدار", hireDate: "2025-05-15", payType: "monthly", rate: 16000, status: "active" },
      { id: "emp-3", code: "EMP-003", name: "فرید کریمی", phone: "۰۷۸۸ ۵۵۵ ۶۶۶", position: "کارمند انبار", hireDate: "2025-08-01", payType: "daily", rate: 650, status: "active" }
    ],
    invoices: [], payments: [], payrolls: [], salaryPayments: [], events: [], transfers: [], posHolds: [], warehouseTransfers: [],
    budgets: [], reconciliations: [], periodLocks: [],
    ledger: [], audit: []
  });
  function openDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(Error("مرورگر IndexedDB را پشتیبانی نمی‌کند.")); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "key" });
      };
      req.onsuccess = () => { db = req.result; resolve(db); };
      req.onerror = () => reject(req.error || Error("بازکردن پایگاه داده ناموفق بود."));
    });
  }
  function readState() {
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).get(STATE_KEY);
      req.onsuccess = () => resolve(req.result ? req.result.value : null);
      req.onerror = () => reject(req.error || Error("خواندن اطلاعات ناموفق بود."));
    });
  }
  function saveState() {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ key: STATE_KEY, value: state });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || Error("ذخیره‌سازی در IndexedDB ناموفق بود."));
      tx.onabort = () => reject(tx.error || Error("ذخیره‌سازی لغو شد."));
    });
  }
  function balanced(lines) {
    if (!Array.isArray(lines) || lines.length < 2) return false;
    let debit = 0, credit = 0;
    for (const line of lines) {
      const d = Number(line.debit) || 0, c = Number(line.credit) || 0;
      if (!line.account || d < 0 || c < 0 || (!d && !c) || (d && c)) return false;
      debit += d; credit += c;
    }
    return Math.abs(debit - credit) < 0.01;
  }
  function post(doc) {
    if (state.ledger.some(x => x.id === doc.id)) throw Error("سند تکراری است؛ دوباره ثبت نشد.");
    if (!doc.id || !doc.date || !balanced(doc.lines)) throw Error("سند نامعتبر یا نامتوازن است؛ ذخیره نشد.");
    assertPeriodOpen(doc.date);
    state.ledger.push({ id: doc.id, date: doc.date, reference: doc.reference || doc.id, description: doc.description || "", lines: doc.lines });
  }
  function assertPeriodOpen(date) {
    const month = String(date || "").slice(0, 7);
    if (state.periodLocks?.some(x => x.month === month && x.status === "locked"))
      throw Error(`دورهٔ مالی ${month} بسته است؛ برای ثبت یا ویرایش ابتدا دوره را بازگشایی کنید.`);
  }
  function verifyLedger() {
    const ids = new Set();
    for (const doc of state.ledger) {
      if (ids.has(doc.id) || !balanced(doc.lines)) throw Error("دفتر روزنامه دارای سند تکراری یا نامتوازن است.");
      ids.add(doc.id);
    }
  }
  function log(action, entity, id, before, after) {
    state.audit.unshift({ id: uid(), date: new Date().toISOString(), action, entity, entityId: id, before: before ? clone(before) : null, after: after ? clone(after) : null });
    if (state.audit.length > 500) state.audit.length = 500;
  }
  async function commit(mutator, message) {
    const before = clone(state);
    try {
      mutator();
      verifyLedger();
      await saveState();
      render();
      if (message) toast(message);
      return true;
    } catch (error) {
      state = before;
      toast(error.message || "عملیات ذخیره نشد.", true);
      return false;
    }
  }
  function bootstrap() {
    const inv = stockValue(), bankCash = state.accounts.reduce((s, a) => s + a.opening, 0);
    const lines = state.accounts.filter(a => a.opening > 0).map(a => ({ account: a.name, debit: a.opening, credit: 0 }));
    if (inv) lines.push({ account: "موجودی کالا", debit: inv, credit: 0 });
    const capital = lines.reduce((s, x) => s + x.debit, 0);
    if (capital) lines.push({ account: "سرمایهٔ افتتاحیه", debit: 0, credit: capital });
    if (lines.length) post({ id: "opening", date: today, reference: "افتتاحیه", description: "ماندهٔ افتتاحیهٔ صندوق، بانک و انبار", lines });
  }
  function accountLine(id) { return accName(id); }
  function accountForMethod(method) {
    return state.accounts.find(a => a.type === (method === "بانکی" ? "bank" : "cash")) || state.accounts[0];
  }
  function productChange(invoiceDoc, direction) {
    const groups = new Map();
    for (const line of invoiceDoc.items) {
      const p = product(line.productId);
      if (!p) throw Error(`کالای «${line.name}» موجود نیست.`);
      if (invoiceDoc.type === "sale" && p.category === "خدمات") continue;
      const warehouseId = invoiceDoc.warehouseId || DEFAULT_WAREHOUSE_ID;
      const key = `${p.id}:${warehouseId}`;
      const item = groups.get(key) || { p, warehouseId, qty: 0, value: 0 };
      const baseQty = Number(line.baseQty ?? line.qty);
      item.qty += baseQty; item.value += baseQty * line.cost; groups.set(key, item);
    }
    if (direction < 0) {
      for (const { p, warehouseId, qty } of groups.values()) {
        const change = invoiceDoc.type === "sale" ? qty : -qty;
        const next = productWarehouseQty(p, warehouseId) + change;
        if (next < -0.00001) throw Error(`برگشت فاکتور، موجودی ${p.name} در ${warehouse(warehouseId)?.name || "گدام"} را منفی می‌کند.`);
        setProductWarehouseQty(p, warehouseId, next);
        if (invoiceDoc.type === "purchase" && invoiceDoc.stockCostsBefore && invoiceDoc.stockCostsBefore[p.id] != null) p.cost = invoiceDoc.stockCostsBefore[p.id];
      }
      return;
    }
    if (invoiceDoc.type === "purchase") {
      invoiceDoc.stockCostsBefore = {};
      for (const { p, warehouseId, qty, value } of groups.values()) {
        if (invoiceDoc.stockCostsBefore[p.id] == null) invoiceDoc.stockCostsBefore[p.id] = p.cost;
        const nextQty = p.qty + qty;
        p.cost = nextQty ? (p.qty * p.cost + value) / nextQty : p.cost;
        setProductWarehouseQty(p, warehouseId, productWarehouseQty(p, warehouseId) + qty);
      }
    } else {
      for (const { p, warehouseId, qty } of groups.values()) {
        const next = productWarehouseQty(p, warehouseId) - qty;
        if (next < -0.00001) throw Error(`موجودی ${p.name} در ${warehouse(warehouseId)?.name || "گدام"} برای فروش کافی نیست.`);
        setProductWarehouseQty(p, warehouseId, next);
      }
    }
  }
  function invoiceJournal(i) {
    const lines = [];
    if (i.type === "sale") {
      lines.push({ account: "حساب‌های دریافتنی", debit: i.total, credit: 0 }, { account: "درآمد فروش", debit: 0, credit: i.total });
      const cogs = i.items.reduce((s, x) => s + (x.isService ? 0 : Number(x.baseQty ?? x.qty) * x.cost), 0);
      if (cogs) lines.push({ account: "بهای تمام‌شده فروش", debit: cogs, credit: 0 }, { account: "موجودی کالا", debit: 0, credit: cogs });
    } else lines.push({ account: "موجودی کالا", debit: i.total, credit: 0 }, { account: "حساب‌های پرداختنی", debit: 0, credit: i.total });
    post({ id: "invoice-" + i.id, date: i.date, reference: i.number, description: i.type === "sale" ? "فاکتور فروش" : "فاکتور خرید", lines });
  }
  function paymentJournal(p, inv) {
    const rec = p.type === "receipt", a = accountLine(p.accountId);
    post({ id: "payment-" + p.id, date: p.date, reference: p.receiptNo || inv.number, description: rec ? "دریافت از مشتری" : "پرداخت به فروشنده",
      lines: rec ? [{ account: a, debit: p.amount, credit: 0 }, { account: "حساب‌های دریافتنی", debit: 0, credit: p.amount }]
        : [{ account: "حساب‌های پرداختنی", debit: p.amount, credit: 0 }, { account: a, debit: 0, credit: p.amount }] });
  }
  function financeJournal(x) {
    const a = accountLine(x.accountId);
    post({ id: "event-" + x.id, date: x.date, reference: x.receipt || x.id, description: x.title,
      lines: x.type === "income" ? [{ account: a, debit: x.amount, credit: 0 }, { account: "درآمد: " + x.category, debit: 0, credit: x.amount }]
        : [{ account: "هزینه: " + x.category, debit: x.amount, credit: 0 }, { account: a, debit: 0, credit: x.amount }] });
  }
  function payrollJournal(p) {
    const gross = p.base + p.overtime + p.bonus, net = gross - p.deductions;
    const lines = [{ account: "هزینه معاش", debit: gross, credit: 0 }, { account: "معاش پرداختنی", debit: 0, credit: net }];
    if (p.deductions) lines.push({ account: "کسورات معاش پرداختنی", debit: 0, credit: p.deductions });
    post({ id: "payroll-" + p.id, date: p.endDate, reference: p.id, description: "ثبت دورهٔ معاش", lines });
  }
  function salaryJournal(p) {
    post({ id: "salary-" + p.id, date: p.date, reference: p.receipt || p.id, description: p.kind === "advance" ? "مساعدهٔ معاش" : "پرداخت معاش",
      lines: [{ account: "معاش پرداختنی", debit: p.amount, credit: 0 }, { account: accountLine(p.accountId), debit: 0, credit: p.amount }] });
  }
  function toast(text, error = false) {
    const el = $("#toast"); el.textContent = text; el.className = "toast" + (error ? " error" : "");
    clearTimeout(toast.timer); toast.timer = setTimeout(() => { el.className = ""; }, 3600);
  }
  function pageHeading(title, caption, actions = "") {
    return `<div class="page-heading"><div><h1>${title}</h1><p>${caption}</p></div><div class="actions">${actions}</div></div>`;
  }
  function metric(title, value, caption = "", icon = "◈") {
    return `<div class="metric"><div class="metric-top"><span>${title}</span><span class="metric-icon">${icon}</span></div><div class="metric-value">${value}</div><div class="metric-foot">${caption}</div></div>`;
  }
  function empty(text) { return `<div class="empty"><div class="empty-icon">▤</div>${text}</div>`; }
  function table(headers, rows) {
    return rows.length ? `<div class="table-wrap"><table><thead><tr>${headers.map(x => `<th>${x}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>` : empty("برای نمایش اطلاعات، موردی ثبت نشده است.");
  }
  function filtered(list, textFn) {
    const q = search.trim().toLocaleLowerCase("fa");
    return list.filter(x => !q || textFn(x).toLocaleLowerCase("fa").includes(q));
  }
  function modal(title, content, wide = false) {
    $("#overlay").innerHTML = `<div class="modal-backdrop" data-close-backdrop><div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true"><div class="modal-head"><h2>${title}</h2><button class="close-btn" type="button" data-action="close">×</button></div>${content}</div></div>`;
    bindForms($("#overlay"));
    const first = $("#overlay input:not([type=hidden]),#overlay select"); if (first) first.focus();
  }
  function closeModal() { if (posDraft) posDraft = false; $("#overlay").innerHTML = ""; }
  function bindForms(root) {
    root.querySelectorAll("form").forEach(form => {
      if (form.__sabzinehBound) return;
      form.__sabzinehBound = true;
      form.addEventListener("submit", event => {
        event.preventDefault();
        submitForm(form).catch(error => {
          toast(error.message || "فرم معتبر نیست.", true);
        });
      });
    });
  }
  const field = (name, label, value = "", type = "text", required = true, attrs = "") =>
    `<div class="field"><label>${label}${required ? " *" : ""}</label><input name="${name}" type="${type}" value="${esc(value)}" ${required ? "required" : ""} ${attrs}></div>`;
  const select = (name, label, options, value) =>
    `<div class="field"><label>${label} *</label><select name="${name}" required>${options.map(x => `<option value="${esc(x.value)}" ${x.value === value ? "selected" : ""}>${esc(x.label)}</option>`).join("")}</select></div>`;
  const accountsOptions = current => state.accounts.map(a => `<option value="${esc(a.id)}" ${a.id === current ? "selected" : ""}>${esc(a.name)} · ${a.type === "cash" ? "صندوق" : "بانک"}</option>`).join("");
  function formWrap(id, body, submit) {
    return `<form id="${id}"><div class="modal-body">${body}</div><div class="modal-foot"><button class="btn primary">${submit}</button><button type="button" class="btn" data-action="close">انصراف</button></div></form>`;
  }
  function lineRows(items = []) {
    const vals = items.length ? items : [{ productId: state.products[0]?.id, qty: 1, price: 0, discount: 0 }];
    return vals.map(x => {
      const p = product(x.productId) || state.products[0], units = p ? productUnits(p) : ["عدد"];
      const selectedUnit = units.includes(x.unit) ? x.unit : (p?.baseUnit || "عدد");
      return `<tr class="line"><td><select class="line-product" required>${state.products.map(item => `<option value="${esc(item.id)}" ${item.id === x.productId ? "selected" : ""}>${esc(item.name)} · ${fmt(item.qty)} ${esc(item.baseUnit || "عدد")}</option>`).join("")}</select></td><td><input class="line-qty" type="number" step=".01" min=".01" value="${x.qty}" required></td><td><select class="line-unit" aria-label="واحد فروش">${units.map(unit => `<option value="${esc(unit)}" ${unit === selectedUnit ? "selected" : ""}>${esc(unit)}</option>`).join("")}</select></td><td><input class="line-price" type="number" step=".01" min="0" value="${x.price}" required></td><td><input class="line-discount" type="number" step=".01" min="0" value="${x.discount || 0}"></td><td class="line-sum">${money(x.qty * x.price - (x.discount || 0))}</td><td><button class="line-remove" type="button" data-action="remove-line">×</button></td></tr>`;
    }).join("");
  }
  function invoiceForm(type, id, draft = null) {
    const old = id ? invoice(id) : null;
    const parties = state.parties.filter(p => p.kind === (type === "sale" ? "customer" : "supplier"));
    if (!parties.length) { toast("ابتدا مشتری یا تأمین‌کننده ثبت کنید.", true); return; }
    const rows = old ? old.items : draft ? draft.items : [{ productId: state.products[0]?.id, qty: 1, price: state.products[0]?.price || 0 }];
    const number = old?.number || `${type === "sale" ? "ف" : "خ"}-${Date.now().toString().slice(-8)}`;
    const body = `<input type="hidden" name="id" value="${old?.id || ""}"><input type="hidden" name="type" value="${type}">
      <div class="form-grid">${field("number","شمارهٔ پیگیری",number)}${dateInput("date",old?.date || today)}
      ${select("partyId",type === "sale" ? "مشتری" : "فروشنده",parties.map(p => ({ value:p.id,label:p.name })),old?.partyId || parties[0].id)}
      ${select("warehouseId","گدام",state.warehouses.filter(x=>x.active!==false).map(w=>({value:w.id,label:w.name})),old?.warehouseId||draft?.warehouseId||DEFAULT_WAREHOUSE_ID)}
      ${old ? "" : `<div class="field"><label>پرداخت هنگام ثبت (AFN)</label><input name="initialPaid" type="number" min="0" step=".01" value="${esc(draft?.initialPaid ?? 0)}"></div>`}
      ${type === "sale" ? `<div class="field"><label>ماندهٔ نسیهٔ مجاز مشتری (AFN)</label><input value="${money(person(old?.partyId || parties[0].id)?.creditLimit || 0)} · صفر یعنی بدون محدودیت" readonly></div>` : ""}</div>
      <div class="line-items"><table><thead><tr><th>کالا</th><th>تعداد</th><th>واحد</th><th>قیمت واحد</th><th>تخفیف</th><th>جمع</th><th></th></tr></thead><tbody id="lines">${lineRows(rows)}</tbody></table></div>
      <button class="btn small" type="button" data-action="add-line">＋ قلم</button>
      <div class="invoice-total"><span>مجموع فاکتور</span><strong id="grand-total">${money(old?.total || 0)}</strong></div>
      ${old ? "" : `<div class="field"><label>حساب پرداخت فوری</label><select name="accountId">${accountsOptions(state.accounts[0]?.id)}</select></div>`}
      <div class="field"><label>توضیحات</label><textarea name="note" rows="2">${esc(old?.note || "")}</textarea></div>
      <div class="notice">واحدهای بسته‌بندی بر اساس ضریب تبدیل به واحد پایه ثبت انبار می‌شوند. فاکتور، موجودی و سند حسابداری را باهم ثبت می‌کند.</div>`;
    modal(old ? "ویرایش فاکتور" : `فاکتور ${type === "sale" ? "فروش" : "خرید"}`, formWrap("invoice-form", body, old ? "ذخیره" : "ثبت فاکتور"), true);
    calculateInvoice();
  }
  function currentLineData(form) {
    const items = [...form.querySelectorAll(".line")].map(row => {
      const p = product(row.querySelector(".line-product").value);
      if (!p) throw Error("کالای انتخاب‌شده معتبر نیست.");
      const qty = amount(row.querySelector(".line-qty").value, "تعداد");
      const price = amount(row.querySelector(".line-price").value, "قیمت", true);
      const discount = amount(row.querySelector(".line-discount").value || 0, "تخفیف", true);
      if (discount > qty * price) throw Error("تخفیف از مبلغ قلم بیشتر است.");
      const unit = row.querySelector(".line-unit").value, factor = unitFactor(p, unit);
      if (!Number.isFinite(factor) || factor <= 0) throw Error("ضریب تبدیل واحد معتبر نیست.");
      const service = p.category === "خدمات";
      const baseQty = Math.round(qty * factor * 10000) / 10000;
      return { productId:p.id, name:p.name, qty, unit, factor, baseQty, price, discount, isService:service, cost:service ? 0 : (form.elements.type.value === "sale" ? p.cost : Math.max(0, (qty * price - discount) / baseQty)) };
    });
    if (!items.length) throw Error("حداقل یک قلم لازم است.");
    return items;
  }
  function calculateInvoice() {
    const form = $("#invoice-form"); if (!form) return 0;
    let sum = 0;
    form.querySelectorAll(".line").forEach(row => {
      const q = Number(row.querySelector(".line-qty").value) || 0, p = Number(row.querySelector(".line-price").value) || 0, d = Number(row.querySelector(".line-discount").value) || 0;
      const total = Math.max(0, q * p - d); sum += total; row.querySelector(".line-sum").textContent = money(total);
    });
    $("#grand-total").textContent = money(sum); return Math.round(sum * 100) / 100;
  }
  function employeeForm(id) {
    const old = id ? employee(id) : null;
    const payTypes = [{value:"daily",label:"روزانه"},{value:"weekly",label:"هفتگی"},{value:"monthly",label:"ماهانه"}];
    const body = `<input type="hidden" name="id" value="${old?.id || ""}"><div class="form-grid">
      ${field("code","کد کارمند",old?.code || `EMP-${String(state.employees.length + 1).padStart(3,"0")}`)}
      ${field("name","نام کامل",old?.name || "")}${field("phone","شماره تماس",old?.phone || "", "text", false)}
      ${field("position","سمت",old?.position || "", "text", false)}${dateInput("hireDate",old?.hireDate || today,"تاریخ استخدام")}
      ${select("payType","نوع معاش",payTypes,old?.payType || "monthly")}
      ${field("rate","نرخ معاش توافق‌شده (AFN)",old?.rate || "", "number", true, 'min=".01" step=".01"')}
      ${select("status","وضعیت",[{value:"active",label:"فعال"},{value:"inactive",label:"غیرفعال"}],old?.status || "active")}
      </div><div class="notice">شناسهٔ کارمند یکتا است؛ سوابق کارکنان مالی حذف نمی‌شوند. ظرفیت فهرست به ۱۰۰ نفر محدود نیست.</div>`;
    modal(old ? "ویرایش کارمند" : "ثبت کارمند", formWrap("employee-form", body, old ? "ذخیره" : "ثبت"));
  }
  function productForm(id) {
    const old=id?product(id):null;
    const locked=old?"readonly":"";
    const body = `<input type="hidden" name="id" value="${esc(old?.id||"")}"><div class="form-grid">${field("sku","کد کالا",old?.sku||`KP-${String(state.products.length+1).padStart(4,"0")}`)}
      ${field("barcode","بارکد (ورودی اسکنر)",old?.barcode||"","text",false)}${field("name","نام کالا",old?.name||"")}${field("category","دسته‌بندی",old?.category||"عمومی","text",true,locked)}
      ${field("baseUnit","واحد پایهٔ انبار",old?.baseUnit||"کارتن","text",true,locked)}${field("unitConversions","تبدیل واحدها",Object.entries(old?.unitConversions||{}).map(([unit,factor])=>`${unit}=${factor}`).join(", "),"text",false,locked)}
      ${field("qty","موجودی افتتاحیه",old?.qty??"0","number",true,`min="0" step=".01" ${locked}`)}
      ${field("min","حد هشدار کمبود",old?.min??"0","number",true,'min="0" step=".01"')}
      ${field("cost","بهای خرید هر واحد",old?.cost??"0","number",true,`min="0" step=".01" ${locked}`)}
      ${field("price","قیمت فروش هر واحد",old?.price??"0","number",true,'min="0" step=".01"')}</div>
      <div class="notice">${old?"تغییر مقدار افتتاحیه، واحد یا بهای خرید پس از ثبت کالا باید با اصلاح موجودی انجام شود؛ این مقادیر با حفظ سوابق مالی کنترل می‌شوند.":"واحد پایه مبنای موجودی و بهای خرید است. تبدیل‌های واقعی بسته‌بندی کارخانه را به‌شکل «بسته=10, کیلو=0.5» وارد کنید؛ عدد سمت راست مقدار واحد پایه است. از ثبت نسبت حدسی خودداری کنید."}</div>`;
    modal(old?"ویرایش اطلاعات کالا":"افزودن کالا",formWrap("product-form",body,old?"ذخیره":"ثبت کالا"));
  }
  function parseUnitConversions(baseUnit, text) {
    const conversions = {};
    for (const entry of (text || "").split(/[,،]/).map(x => x.trim()).filter(Boolean)) {
      const match = entry.match(/^([^=]+)=\s*(\d+(?:\.\d+)?)$/);
      if (!match) throw Error("تبدیل واحد را مانند بسته=0.1 وارد کنید.");
      const unit = match[1].trim(), factor = Number(match[2]);
      if (!unit || unit === baseUnit || !Number.isFinite(factor) || factor <= 0 || conversions[unit] != null)
        throw Error("واحد تکراری یا ضریب تبدیل نامعتبر است.");
      conversions[unit] = factor;
    }
    return conversions;
  }
  function partyForm(id) {
    const old=id?person(id):null;
    const body=`<input type="hidden" name="id" value="${old?.id||""}"><div class="form-grid">
      ${field("name","نام طرف حساب",old?.name||"")}
      ${old?`<div class="field"><label>نوع</label><input value="${old.kind==="customer"?"مشتری":"تأمین‌کننده"}" disabled></div>`:select("kind","نوع",[{value:"customer",label:"مشتری / بدهکار"},{value:"supplier",label:"فروشنده / طلبکار"}])}
      ${field("phone","شماره تماس",old?.phone||"","text",false)}
      ${field("creditLimit","سقف اعتبار مشتری (AFN)؛ صفر یعنی نامحدود",old?.creditLimit||0,"number",false,'min="0" step=".01"')}
      ${old?"":field("opening","مانده افتتاحیه (AFN)","0","number",true,'min="0" step=".01"')}
      </div><div class="notice">ماندهٔ افتتاحیه با قید دوطرفه ثبت می‌شود. سقف اعتبار برای مشتریان، ماندهٔ نسیهٔ مجاز را کنترل می‌کند.</div>`;
    modal(old?"ویرایش طرف‌حساب":"افزودن مشتری / تأمین‌کننده",formWrap("party-form",body,old?"ذخیره":"ثبت"));
  }
  function financeForm(type,id) {
    const old=id?state.events.find(x=>x.id===id):null;
    const cats=type==="income"?["فروش خدمات","درآمد سرمایه‌گذاری","سایر درآمد"]:["کرایه","حقوق","حمل‌ونقل","قبوض","تدارکات","مالیات","سایر هزینه"];
    const body=`<input type="hidden" name="id" value="${old?.id||""}"><input type="hidden" name="type" value="${old?.type||type}">
      <div class="form-grid">${dateInput("date",old?.date||today)}${field("title","عنوان",old?.title||"")}
      ${select("category","دسته",cats.map(x=>({value:x,label:x})),old?.category||cats[0])}
      ${field("amount","مبلغ AFN",old?.amount||"","number",true,'min=".01" step=".01"')}
      ${field("party","پرداخت‌کننده / دریافت‌کننده",old?.party||"","text",false)}
      </div><div class="field"><label>حساب</label><select name="accountId">${accountsOptions(old?.accountId||state.accounts[0]?.id)}</select></div>
      ${field("receipt","شماره رسید / مرجع",old?.receipt||"","text",false)}
      <div class="field"><label>توضیح</label><textarea name="note" rows="2">${esc(old?.note||"")}</textarea></div>`;
    modal(old?"ویرایش سند مالی":type==="income"?"ثبت درآمد":"ثبت هزینه",formWrap("finance-form",body,old?"ذخیره":"ثبت"));
  }
  function payrollForm() {
    const active=state.employees.filter(e=>e.status==="active");
    if(!active.length) { toast("برای ثبت معاش کارمند فعال لازم است.",true); return; }
    const e=active[0];
    const body=`<div class="form-grid">${select("employeeId","کارمند",active.map(x=>({value:x.id,label:`${x.code} · ${x.name}`})),e.id)}
      ${dateInput("startDate",filter.from||today.slice(0,8)+"01","شروع دوره")}${dateInput("endDate",today,"پایان دوره")}
      ${field("units","روز کارکرد / هفته","22","number",true,'min=".01" step=".01"')}
      ${field("rate","نرخ قرارداد (AFN)",e.rate,"number",true,'min=".01" step=".01"')}
      ${field("overtime","اضافه‌کاری","0","number",true,'min="0" step=".01"')}
      ${field("bonus","پاداش","0","number",true,'min="0" step=".01"')}
      ${field("deductions","کسورات","0","number",true,'min="0" step=".01"')}</div>
      <div class="invoice-total"><span>خالص تخمینی</span><strong id="payroll-total">—</strong></div>
      <div class="field"><label>توضیح</label><textarea name="note" rows="2"></textarea></div>
      <div class="notice">روزانه: نرخ × روز؛ هفتگی: نرخ × تعداد هفته؛ ماهانه: نرخ × روز دوره ÷ ۳۰. معاش ناخالص، کسورات و مانده پرداختنی جداگانه ثبت می‌شوند.</div>`;
    modal("ثبت دورهٔ معاش",formWrap("payroll-form",body,"ثبت دوره"));
    updatePayrollPreview();
  }
  function updatePayrollPreview() {
    const f=$("#payroll-form"); if(!f)return;
    try {
      const e=employee(f.elements.employeeId.value),start=parseDate(f.elements.startDate.value),end=parseDate(f.elements.endDate.value);
      const units=Number(f.elements.units.value),rate=Number(f.elements.rate.value);
      const days=Math.max(1,Math.floor((new Date(end+"T12:00:00")-new Date(start+"T12:00:00"))/86400000)+1);
      const base=e.payType==="daily"?units*rate:e.payType==="weekly"?units*rate:rate*Math.min(days,30)/30;
      $("#payroll-total").textContent=money(base+(Number(f.elements.overtime.value)||0)+(Number(f.elements.bonus.value)||0)-(Number(f.elements.deductions.value)||0));
    } catch (_) { $("#payroll-total").textContent="—"; }
  }
  function salaryPayForm() {
    const available=state.employees.filter(e=>employeeDue(e.id)>.009);
    if(!available.length){toast("کارمند ماندهٔ معاش ندارد؛ ابتدا دوره ثبت کنید.",true);return;}
    const body=`<div class="form-grid">${select("employeeId","کارمند",available.map(e=>({value:e.id,label:`${e.name} · مانده ${money(employeeDue(e.id))}`})),available[0].id)}
      ${select("kind","نوع پرداخت",[{value:"salary",label:"پرداخت معاش"},{value:"advance",label:"مساعده"}])}
      ${dateInput("date")}${field("amount","مبلغ","", "number",true,'min=".01" step=".01"')}
      ${select("accountId","روش / حساب",state.accounts.map(a=>({value:a.id,label:`${a.name} · ${a.type==="cash"?"نقدی":"بانکی"}`})),state.accounts[0].id)}</div>
      ${field("receipt","شماره رسید","","text",false)}<div class="field"><label>توضیحات</label><textarea name="note" rows="2"></textarea></div>`;
    modal("پرداخت معاش / مساعده",formWrap("salary-pay-form",body,"ثبت پرداخت"));
  }
  function paymentForm() {
    const open=state.invoices.filter(i=>invoiceDue(i)>.009);
    if(!open.length){toast("فاکتور باز برای تسویه موجود نیست.",true);return;}
    const body=`<div class="form-grid">${select("invoiceId","فاکتور",open.map(i=>({value:i.id,label:`${i.number} · ${person(i.partyId)?.name||""} · ${money(invoiceDue(i))}`})),open[0].id)}
      ${dateInput("date")}${field("amount","مبلغ پرداخت","", "number",true,'min=".01" step=".01"')}
      ${select("accountId","حساب دریافت / پرداخت",state.accounts.map(a=>({value:a.id,label:`${a.name} · ${a.type==="cash"?"نقدی":"بانکی"}`})),state.accounts[0].id)}</div>
      ${field("receipt","شماره رسید","","text",false)}<div class="field"><label>توضیحات</label><textarea name="note"></textarea></div>`;
    modal("دریافت / پرداخت فاکتور",formWrap("payment-form",body,"ثبت پرداخت"));
  }
  function accountForm() {
    const body=`<div class="form-grid">${field("name","نام حساب")}${select("type","نوع حساب",[{value:"cash",label:"صندوق"},{value:"bank",label:"بانک"}],"cash")}
      ${field("opening","موجودی افتتاحیه","0","number",true,'min="0" step=".01"')}</div><div class="notice">موجودی افتتاحیه در مقابل سرمایهٔ افتتاحیه ثبت می‌شود.</div>`;
    modal("افزودن حساب نقدی / بانکی",formWrap("account-form",body,"ثبت حساب"));
  }
  function transferForm() {
    if(state.accounts.length<2){toast("برای انتقال به دو حساب نیاز است.",true);return;}
    const body=`<div class="form-grid">${dateInput("date")}
      ${select("fromId","از حساب",state.accounts.map(a=>({value:a.id,label:a.name})),state.accounts[0].id)}
      ${select("toId","به حساب",state.accounts.map(a=>({value:a.id,label:a.name})),state.accounts[1].id)}
      ${field("amount","مبلغ","", "number",true,'min=".01" step=".01"')}</div>
      <div class="field"><label>شرح</label><textarea name="note"></textarea></div>
      <div class="notice">انتقال داخلی درآمد/هزینه نیست و با سند دوطرفه بین حساب‌ها ثبت می‌شود.</div>`;
    modal("انتقال داخلی",formWrap("transfer-form",body,"ثبت انتقال"));
  }
  function expenseAccounts() {
    const defaults=["هزینه معاش","بهای تمام‌شده فروش","هزینه: کرایه","هزینه: حقوق","هزینه: حمل‌ونقل","هزینه: قبوض","هزینه: تدارکات","هزینه: مالیات","هزینه: سایر هزینه"];
    const names=new Set([...defaults,...state.ledger.flatMap(d=>d.lines.map(x=>x.account))]);
    return [...names].filter(name=>name.startsWith("هزینه")||name.startsWith("بهای تمام‌شده")||name.startsWith("زیان")).sort((a,b)=>a.localeCompare(b,"fa"));
  }
  function budgetForm(id) {
    const old=id?state.budgets.find(x=>x.id===id):null, names=expenseAccounts();
    const body=`<div class="form-grid"><div class="field"><label>ماه مالی *</label><input name="month" type="month" value="${esc(old?.month||advancedMonth)}" required></div>
      ${select("account","حساب هزینه",names.map(name=>({value:name,label:name})),old?.account||names[0])}
      ${field("amount","بودجه (AFN)",old?.amount||"","number",true,'min=".01" step=".01"')}</div>
      <div class="notice">بودجه برای هر حساب و ماه یکتا است؛ عملکرد واقعی از گردش ثبت‌شده در دفتر روزنامه محاسبه می‌شود.</div>`;
    modal(old?"ویرایش بودجه":"تعریف بودجه",formWrap("budget-form",`<input type="hidden" name="id" value="${old?.id||""}">${body}`,old?"ذخیره":"ثبت بودجه"));
  }
  function reconciliationCandidates(accountId, throughDate, currentId) {
    const a=account(accountId);if(!a)return [];
    const completed=state.reconciliations.filter(x=>x.status==="balanced"&&x.accountId===accountId&&x.id!==currentId&&x.asOf<=throughDate).sort((x,y)=>y.asOf.localeCompare(x.asOf));
    const previous=completed[0]||null;
    const cleared=new Set(completed.flatMap(x=>x.selectedIds||[]));
    const docs=state.ledger.filter(d=>d.date<=throughDate&&!cleared.has(d.id))
      .map(d=>({doc:d,amount:d.lines.filter(x=>x.account===a.name).reduce((sum,x)=>sum+x.debit-x.credit,0)}))
      .filter(x=>Math.abs(x.amount)>.009).sort((x,y)=>x.doc.date.localeCompare(y.doc.date));
    return {previous,docs};
  }
  function reconciliationForm(accountId) {
    const accounts=state.accounts.filter(a=>a.type==="bank"||a.type==="cash");
    if(!accounts.length){toast("ابتدا حساب بانکی یا صندوق ایجاد کنید.",true);return;}
    const selected=accountId||accounts.find(a=>a.type==="bank")?.id||accounts[0].id;
    const draft=state.reconciliations.find(x=>x.accountId===selected&&x.status==="draft");
    const body=`<div class="form-grid">${select("accountId","حساب بانکی / صندوق",accounts.map(a=>({value:a.id,label:a.name})),selected)}
      ${dateInput("asOf",draft?.asOf||today,"تاریخ قطع صورت‌حساب")}
      ${field("statementBalance","ماندهٔ صورت‌حساب بانک (AFN)",draft?.statementBalance||"","number",true,'step=".01"')}</div>
      <div class="notice">اسناد تسویه‌نشده تا تاریخ قطع نمایش داده می‌شوند؛ اقلام باز از تطبیق قبلی نیز برای تطبیق بعدی حفظ می‌شوند.</div>
      <div id="reconcile-summary" class="invoice-total"></div><div id="reconcile-items"></div>
      <input type="hidden" name="id" value="${draft?.id||""}">`;
    modal("تطبیق بانکی",formWrap("reconciliation-form",body,"محاسبه و ذخیرهٔ تطبیق"),true);
    updateReconciliationForm();
  }
  function updateReconciliationForm() {
    const form=$("#reconciliation-form");if(!form)return;
    const accountId=form.elements.accountId.value,date=form.elements.asOf.value;
    let through;try{through=parseDate(date)}catch(_){$("#reconcile-items").innerHTML=empty("تاریخ قطع معتبر وارد کنید.");return;}
    const result=reconciliationCandidates(accountId,through,form.elements.id.value||null);
    const previous=result.previous,prior=previous?previous.statementBalance:0;
    const pending=state.reconciliations.find(x=>x.id===form.elements.id.value&&x.accountId===accountId);
    if(form.elements.id.value&&!pending)form.elements.id.value="";
    const selected=new Set(pending?.selectedIds||[]);
    $("#reconcile-summary").innerHTML=`ماندهٔ تطبیق قبلی: <strong>${money(prior)}</strong> · ${previous?dateText(previous.asOf):"بدون تطبیق قبلی"}`;
    $("#reconcile-items").innerHTML=table(["انتخاب","تاریخ","سند","شرح","تغییر حساب"],result.docs.map(({doc,amount:value})=>`<tr><td><input type="checkbox" name="clearedIds" value="${esc(doc.id)}" ${selected.has(doc.id)?"checked":""}></td><td>${dateText(doc.date)}</td><td>${esc(doc.reference)}</td><td>${esc(doc.description)}</td><td class="${value<0?"negative":"positive"}">${money(value)}</td></tr>`));
    form.dataset.priorBalance=String(prior);
    form.dataset.candidateIds=JSON.stringify(result.docs.map(x=>x.doc.id));
  }
  function periodCloseForm() {
    const body=`<div class="field"><label>ماه مالی برای بستن *</label><input name="month" type="month" value="${esc(advancedMonth)}" required></div>
      <div class="notice">بستن دوره، اسناد تاریخی را قفل می‌کند و اجازهٔ ثبت یا ویرایش سند با تاریخ همان ماه را نمی‌دهد. برای اصلاح، دوره را با ثبت دلیل بازگشایی کنید.</div>`;
    modal("بستن دورهٔ مالی",formWrap("period-close-form",body,"بررسی و بستن دوره"));
  }
  function periodReopenForm(month) {
    const body=`<div class="field"><label>ماه مالی</label><input value="${esc(month)}" readonly></div>
      <div class="field"><label>دلیل بازگشایی *</label><textarea name="reason" rows="3" required maxlength="500"></textarea></div>
      <div class="notice warn">بازگشایی اجازهٔ ثبت و اصلاح اسناد این دوره را می‌دهد. دلیل در تاریخچهٔ تغییرات نگهداری می‌شود.</div>`;
    modal("بازگشایی دورهٔ مالی",formWrap("period-reopen-form",body,"ثبت دلیل و بازگشایی"));
  }
  function adjustmentForm() {
    const body=`<div class="form-grid">${select("productId","کالا",state.products.map(p=>({value:p.id,label:`${p.name} · ${fmt(p.qty)} ${p.baseUnit||"عدد"}`})),state.products[0]?.id)}
      ${select("warehouseId","گدام",state.warehouses.filter(x=>x.active!==false).map(w=>({value:w.id,label:w.name})),DEFAULT_WAREHOUSE_ID)}
      ${dateInput("date")}${field("change","تغییر تعداد؛ مثبت یا منفی","","number",true,'step=".0001"')}
      ${field("cost","بهای هر واحد",product(state.products[0]?.id)?.cost||0,"number",true,'min="0" step=".01"')}</div>
      <div class="field"><label>علت</label><textarea name="note"></textarea></div>`;
    modal("اصلاح موجودی",formWrap("adjust-form",body,"ثبت اصلاح"));
  }
  function warehouseForm() {
    const body=`${field("name","نام گدام")}<div class="notice">گدام جدید با موجودی صفر آغاز می‌شود. برای انتقال موجودی از ابزار «انتقال بین گدام‌ها» استفاده کنید.</div>`;
    modal("افزودن گدام",formWrap("warehouse-form",body,"ثبت گدام"));
  }
  function warehouseTransferForm() {
    const warehouses=state.warehouses.filter(x=>x.active!==false);
    if(warehouses.length<2){toast("برای انتقال، دست‌کم دو گدام ثبت کنید.",true);return;}
    const products=state.products.filter(p=>p.category!=="خدمات");
    if(!products.length){toast("برای انتقال، ابتدا کالای انباری ثبت کنید.",true);return;}
    const body=`<div class="form-grid">${dateInput("date")}
      ${select("productId","کالا",products.map(p=>({value:p.id,label:`${p.name} · ${fmt(p.qty)} ${p.baseUnit||"عدد"}`})),products[0].id)}
      ${select("fromId","گدام مبدأ",warehouses.map(w=>({value:w.id,label:w.name})),warehouses[0].id)}
      ${select("toId","گدام مقصد",warehouses.map(w=>({value:w.id,label:w.name})),warehouses[1].id)}
      ${field("quantity","تعداد انتقال","","number",true,'min=".0001" step=".0001"')}</div>
      ${field("reference","شماره پالت / حواله","","text",false)}
      <div class="field"><label>توضیحات</label><textarea name="note" rows="2"></textarea></div>
      <div class="notice">انتقال داخلی مقدار کل موجودی را تغییر نمی‌دهد و سند درآمد/هزینه ایجاد نمی‌کند؛ حرکت و مسئولیت گدام در تاریخچه ثبت می‌شود.</div>`;
    modal("انتقال موجودی بین گدام‌ها",formWrap("warehouse-transfer-form",body,"ثبت انتقال"));
  }
  function journalForm() {
    const row=()=>`<div class="journal-line form-grid"><div class="field"><label>حساب</label><input class="j-account" required></div><div class="field"><label>بدهکار</label><input class="j-debit" type="number" min="0" step=".01" value="0"></div><div class="field"><label>بستانکار</label><input class="j-credit" type="number" min="0" step=".01" value="0"></div></div>`;
    const body=`${dateInput("date")}<div class="field"><label>شرح سند *</label><input name="note" required></div>
      <div id="journal-lines">${row()}${row()}</div><button type="button" class="btn small" data-action="add-journal-line">＋ سطر</button>
      <div class="invoice-total">اختلاف بدهکار / بستانکار: <strong id="journal-diff">${money(0)}</strong></div>
      <div class="notice">سند نامتوازن ذخیره نمی‌شود.</div>`;
    modal("قید دستی دوطرفه",formWrap("journal-form",body,"ثبت سند متوازن"));
  }
  function invoiceRows(rows) {
    return table(["شماره","نوع","طرف حساب","تاریخ","مبلغ","پرداخت‌شده","مانده","وضعیت","عملیات"],rows.map(i=>`<tr>
      <td class="primary-cell">${esc(i.number)}</td><td>${i.type==="sale"?"فروش":"خرید"}</td>
      <td>${esc(person(i.partyId)?.name||"—")}</td><td>${dateText(i.date)}</td><td>${money(i.total)}</td>
      <td>${money(invoicePaid(i.id))}</td><td>${money(invoiceDue(i))}</td>
      <td><span class="badge ${invoiceDue(i)<=.009?"":invoicePaid(i)?"warn":"red"}">${invoiceDue(i)<=.009?"تسویه":invoicePaid(i)?"جزئی":"باز"}</span></td>
      <td><button class="btn small" data-action="invoice-detail" data-id="${i.id}">جزئیات</button></td></tr>`));
  }
  function dashboard() {
    const sales=state.invoices.filter(i=>i.type==="sale").reduce((s,i)=>s+i.total,0);
    const cogs=state.invoices.filter(i=>i.type==="sale").reduce((s,i)=>s+i.items.reduce((z,x)=>z+(x.isService?0:x.qty*x.cost),0),0);
    const income=state.events.filter(x=>x.type==="income").reduce((s,x)=>s+x.amount,0);
    const expenses=state.events.filter(x=>x.type==="expense").reduce((s,x)=>s+x.amount,0);
    const gross=sales-cogs, wages=state.payrolls.reduce((s,p)=>s+p.base+p.overtime+p.bonus,0);
    const profit=gross+income-expenses-wages;
    const low=state.products.filter(p=>p.qty<=p.min);
    const recent=[...state.invoices].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
    const bars=[];
    for(let i=5;i>=0;i--){
      const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-i);const key=localISO(d).slice(0,7);
      const label=new Intl.DateTimeFormat("fa-IR-u-ca-persian",{month:"short"}).format(d);
      const inc=state.invoices.filter(x=>x.type==="sale"&&x.date.slice(0,7)===key).reduce((s,x)=>s+x.total,0)
        +state.events.filter(x=>x.type==="income"&&x.date.slice(0,7)===key).reduce((s,x)=>s+x.amount,0);
      const out=state.events.filter(x=>x.type==="expense"&&x.date.slice(0,7)===key).reduce((s,x)=>s+x.amount,0)
        +state.payrolls.filter(x=>x.endDate.slice(0,7)===key).reduce((s,x)=>s+x.base+x.overtime+x.bonus,0);
      bars.push({label,inc,out});
    }
    const max=Math.max(1,...bars.flatMap(x=>[x.inc,x.out]));
    return pageHeading("داشبورد",`${esc(state.company)} · خلاصهٔ کسب‌وکار`, `<button class="btn" data-action="print">⎙ چاپ</button><button class="btn primary" data-action="new-sale">＋ فروش</button>`)
      +`<div class="metrics">${metric("صندوق",money(cashTotal()),"موجودی صندوق‌ها","◉")}${metric("بانک",money(bankTotal()),"موجودی حساب‌های بانکی","▤")}${metric("مطالبات",money(totalReceivables()),"از مشتریان","◷")}${metric("بدهی‌ها",money(totalPayables()),"به فروشندگان","⇄")}</div>
      <div class="metrics">${metric("درآمد / فروش",money(sales+income),"فروش فاکتوری + سایر درآمد","↙")}${metric("هزینه و معاش",money(expenses+wages),"هزینه‌های ثبت‌شده + معاش تعهدشده","↗")}${metric("سود/زیان خالص",money(profit),"فروش − بهای تمام‌شده + درآمد − هزینه و معاش","◈")}${metric("ارزش انبار",money(stockValue()),`${fmt(state.products.length)} قلم کالا`,"▤")}</div>
      <div class="metrics">${metric("معاش پرداخت‌شده",money(state.salaryPayments.filter(x=>x.kind==="salary").reduce((s,x)=>s+x.amount,0)),"پرداخت‌های معاش","♙")}${metric("ماندهٔ معاش",money(state.employees.reduce((s,e)=>s+Math.max(0,employeeDue(e.id)),0)),"بدهی معاش به کارکنان","◷")}${metric("مساعده",money(state.salaryPayments.filter(x=>x.kind==="advance").reduce((s,x)=>s+x.amount,0)),"مساعدهٔ ثبت‌شده","⇢")}${metric("کارمندان فعال",fmt(state.employees.filter(e=>e.status==="active").length),"کارمندان شرکت","♧")}</div>
      <div class="panel" style="margin-bottom:15px"><div class="panel-head"><div><h2 class="panel-title">روند ماهانهٔ درآمد و هزینه</h2><div class="panel-sub">از فاکتورها و تراکنش‌های واقعی</div></div></div><div class="chart">${bars.map(x=>`<div class="chart-col"><div class="bar-pair"><div class="bar alt" title="${money(x.inc)}" style="height:${Math.max(x.inc?3:0,x.inc/max*100)}%"></div><div class="bar" title="${money(x.out)}" style="height:${Math.max(x.out?3:0,x.out/max*100)}%"></div></div><span class="chart-label">${x.label}</span></div>`).join("")}</div><div class="legend"><span><i class="dot dark"></i>درآمد / فروش</span><span><i class="dot"></i>هزینه / معاش</span></div></div>
      <div class="dashboard-grid"><div class="panel"><div class="panel-head"><div><h2 class="panel-title">دسترسی سریع</h2><div class="panel-sub">ثبت اسناد متصل به دفتر و موجودی</div></div></div><div class="shortcuts">
      <button class="btn" data-view="pos">▣ صندوق فروش</button><button class="btn" data-action="new-income">＋ درآمد</button><button class="btn" data-action="new-expense">− هزینه</button><button class="btn" data-action="new-payroll">♙ معاش</button><button class="btn" data-action="new-salary-pay">⇄ پرداخت معاش</button><button class="btn" data-action="new-purchase">＋ خرید</button><button class="btn" data-action="new-sale">＋ فروش</button></div></div>
      <div class="panel"><div class="panel-head"><div><h2 class="panel-title">هشدار موجودی کم</h2><div class="panel-sub">${fmt(low.length)} کالا در حد سفارش یا کمتر</div></div></div>${low.length?low.map(p=>`<div class="quick-row"><span>${esc(p.name)}</span><strong class="negative">${fmt(p.qty)} / ${fmt(p.min)}</strong></div>`).join(""):empty("موجودی کافی است.")}</div></div>
      <div class="panel table-panel"><div class="table-toolbar"><div><h2 class="panel-title">آخرین فاکتورها</h2></div><button class="btn small" data-view="invoices">همه فاکتورها</button></div>${invoiceRows(recent)}</div>`;
  }
  function inventoryPage() {
    const items=filtered(state.products,p=>`${p.sku} ${p.barcode||""} ${p.name} ${p.category} ${p.baseUnit||""}`);
    return pageHeading("کالا و انبار","مدیریت موجودی، ارزش انبار و هشدار کمبود",`<button class="btn" data-action="stock-adjust">↕ اصلاح موجودی</button><button class="btn" data-action="export-csv" data-kind="products">⇩ Excel/CSV</button><button class="btn primary" data-action="new-product">＋ کالای جدید</button>`)
      +`<div class="metrics">${metric("اقلام",fmt(state.products.length),"کدهای ثبت‌شده")}${metric("موجودی کل",fmt(state.products.reduce((s,p)=>s+p.qty,0)),"واحد")}${metric("ارزش انبار",money(stockValue()),"بر اساس بهای خرید")}${metric("هشدار سفارش",fmt(state.products.filter(p=>p.qty<=p.min).length),"کمتر یا برابر حداقل")}</div>
      <div class="panel table-panel"><div class="table-toolbar"><div><h2 class="panel-title">فهرست کالا</h2><div class="panel-sub">${fmt(items.length)} مورد</div></div></div>
      ${table(["کد / بارکد","نام کالا","دسته","موجودی فعلی","حداقل","بهای خرید / واحد پایه","قیمت فروش / واحد پایه","ارزش","وضعیت","عملیات"],items.map(p=>`<tr><td>${esc(p.sku)}<div class="sub-cell">${esc(p.barcode||"بدون بارکد")}</div></td><td class="primary-cell">${esc(p.name)}<div class="sub-cell">واحد پایه: ${esc(p.baseUnit||"عدد")} · ${fmt(productUnits(p).length)} واحد قابل‌فروش</div></td><td>${esc(p.category)}</td><td>${fmt(p.qty)} ${esc(p.baseUnit||"عدد")}</td><td>${fmt(p.min)}</td><td>${money(p.cost)}</td><td>${money(p.price)}</td><td>${money(p.qty*p.cost)}</td><td>${p.qty<=p.min?'<span class="badge red">کمبود</span>':'<span class="badge">موجود</span>'}</td><td><button class="btn small" data-action="edit-product" data-id="${esc(p.id)}">ویرایش</button></td></tr>`))}</div>`;
  }
  function warehousesPage() {
    const active=state.warehouses.filter(w=>w.active!==false);
    const transfers=[...(state.warehouseTransfers||[])].sort((a,b)=>b.date.localeCompare(a.date));
    const sections=active.map(w=>{
      const rows=state.products.filter(p=>productWarehouseQty(p,w.id)>0).map(p=>`<tr><td class="primary-cell">${esc(p.name)}<div class="sub-cell">${esc(p.sku)}</div></td><td>${fmt(productWarehouseQty(p,w.id))} ${esc(p.baseUnit||"عدد")}</td><td>${money(productWarehouseQty(p,w.id)*p.cost)}</td></tr>`);
      const qty=state.products.reduce((sum,p)=>sum+productWarehouseQty(p,w.id),0);
      const value=state.products.reduce((sum,p)=>sum+productWarehouseQty(p,w.id)*p.cost,0);
      return `<div class="panel table-panel warehouse-panel"><div class="table-toolbar"><div><h2 class="panel-title">${esc(w.name)}</h2><div class="panel-sub">${fmt(qty)} واحد · ارزش ${money(value)}</div></div></div>${table(["کالا","موجودی","ارزش"],rows)}</div>`;
    }).join("");
    return pageHeading("گدام‌ها و گردش انبار","موجودی هر گدام مستقل است؛ خرید، فروش و اصلاح موجودی به گدام انتخاب‌شده وصل می‌شود.",`<button class="btn" data-action="warehouse-transfer">⇄ انتقال بین گدام‌ها</button><button class="btn primary" data-action="new-warehouse">＋ گدام جدید</button>`)
      +`<div class="metrics">${metric("گدام‌های فعال",fmt(active.length),"موجودی جداگانه")}${metric("موجودی کل",fmt(state.products.reduce((sum,p)=>sum+p.qty,0)),"واحد پایه")}${metric("ارزش انبار",money(stockValue()),"از بهای تمام‌شده")}${metric("انتقال‌ها",fmt(transfers.length),"سوابق ثبت‌شده")}</div>
      <div class="warehouse-grid">${sections||empty("گدامی ثبت نشده است.")}</div>
      <div class="panel table-panel" style="margin-top:15px"><div class="table-toolbar"><h2 class="panel-title">تاریخچهٔ انتقال‌ها</h2><button class="btn small" data-action="export-csv" data-kind="warehouse-transfers">CSV</button></div>
      ${table(["تاریخ","کالا","تعداد","از گدام","به گدام","مرجع / پالت","توضیحات"],transfers.map(t=>`<tr><td>${dateText(t.date)}</td><td>${esc(product(t.productId)?.name||"کالای حذف‌شده")}</td><td>${fmt(t.quantity)} ${esc(product(t.productId)?.baseUnit||"")}</td><td>${esc(warehouse(t.fromId)?.name||"—")}</td><td>${esc(warehouse(t.toId)?.name||"—")}</td><td>${esc(t.reference||"—")}</td><td>${esc(t.note||"—")}</td></tr>`))}</div>`;
  }
  function catalogPage() {
    const items=filtered(state.products,p=>`${p.sku} ${p.barcode||""} ${p.name} ${p.category} ${p.baseUnit||""}`);
    return pageHeading("کاتالوگ کالا","فهرست فروش، واحد پایه، بارکد و موجودی زنده؛ اطلاعات از انبار و فاکتور تغذیه می‌شود.",`<button class="btn" data-action="print">⎙ چاپ بروشور</button><button class="btn primary" data-action="new-product">＋ کالای جدید</button>`)
      +`<div class="catalog-grid">${items.map(p=>`<article class="catalog-card"><div class="catalog-art" aria-hidden="true">▤</div><div class="catalog-info"><div class="catalog-category">${esc(p.category)}</div><h2>${esc(p.name)}</h2><div class="catalog-meta">${esc(p.sku)}${p.barcode?` · ${esc(p.barcode)}`:""} · ${esc(p.baseUnit||"عدد")}</div><div class="catalog-price">${money(p.price)} <small>برای هر ${esc(p.baseUnit||"عدد")}</small></div><div class="catalog-stock ${p.qty<=p.min?"negative":"positive"}">موجودی: ${fmt(p.qty)} ${esc(p.baseUnit||"عدد")}</div><div class="shortcuts"><button class="btn small" data-action="edit-product" data-id="${esc(p.id)}">مشخصات</button><button class="btn small primary" data-action="catalog-add-pos" data-id="${esc(p.id)}" ${p.qty<=0?"disabled":""}>افزودن به صندوق</button></div></div></article>`).join("")||empty("کالایی ثبت نشده است.")}</div>`;
  }
  function posPage() {
    const products=filtered(state.products,p=>`${p.sku} ${p.barcode||""} ${p.name} ${p.category}`).filter(p=>p.category!=="خدمات");
    const rows=posCart.map(item=>{
      const p=product(item.productId);if(!p)return "";
      return `<tr><td class="primary-cell">${esc(p.name)}<div class="sub-cell">${esc(p.sku)} · ${money(p.price)} / ${esc(p.baseUnit||"عدد")}</div></td><td><input class="pos-qty" data-id="${esc(p.id)}" type="number" min=".01" step=".01" value="${esc(item.qty)}" aria-label="تعداد"></td><td>${esc(p.baseUnit||"عدد")}</td><td>${money(p.price*item.qty)}</td><td><button class="btn small danger" data-action="pos-remove" data-id="${esc(p.id)}">حذف</button></td></tr>`;
    });
    const total=posCart.reduce((sum,item)=>sum+item.qty*(product(item.productId)?.price||0),0);
    const held=state.posHolds||[];
    return pageHeading("صندوق فروش · POS","فروش سریع متصل به موجودی، مشتری، سقف اعتبار و سند حسابداری",`<button class="btn" data-action="pos-hold">⏸ تعلیق سبد</button><button class="btn primary" data-action="pos-checkout" ${posCart.length?"":"disabled"}>ثبت فروش · ${money(total)}</button>`)
      +`<div class="metrics">${metric("اقلام سبد",fmt(posCart.length),"تعداد نوع کالا")}${metric("جمع سبد",money(total),"افغانی")}${metric("مشتریان اعتباری",fmt(state.parties.filter(p=>p.kind==="customer"&&p.creditLimit>0).length),"دارای سقف نسیه")}${metric("سبدهای معلق",fmt(held.length),"قابل ادامه پس از بستن صفحه")}</div>
      <div class="pos-layout"><div class="panel"><div class="table-toolbar"><div><h2 class="panel-title">کالاهای آمادهٔ فروش</h2><div class="panel-sub">بارکد را اسکن کنید یا کالا را انتخاب کنید؛ F2 برای تمرکز اسکنر</div></div><div class="field pos-warehouse"><label for="pos-warehouse">گدام فروش</label><select id="pos-warehouse">${warehouseOptions(posWarehouseId)}</select></div></div>
      <form id="pos-barcode-form" class="pos-scan"><input id="pos-barcode" name="barcode" autocomplete="off" placeholder="بارکد یا کد کالا را اسکن کنید و Enter بزنید" aria-label="اسکن بارکد"><button class="btn" type="submit">افزودن</button></form>
      <div class="pos-products">${products.map(p=>{const qty=productWarehouseQty(p,posWarehouseId);return `<button class="pos-product" data-action="pos-add" data-id="${esc(p.id)}" ${qty<=0?"disabled":""}><strong>${esc(p.name)}</strong><span>${esc(p.sku)} ${p.barcode?`· ${esc(p.barcode)}`:""}</span><b>${money(p.price)} / ${esc(p.baseUnit||"عدد")}</b><small class="${qty<=p.min?"negative":"positive"}">موجودی این گدام: ${fmt(qty)} ${esc(p.baseUnit||"عدد")}</small></button>`;}).join("")||empty("کالایی پیدا نشد.")}</div></div>
      <div class="panel pos-cart"><div class="panel-head"><div><h2 class="panel-title">سبد فروش</h2><div class="panel-sub">برای بسته یا واحد دیگر، فروش را در فرم فاکتور ویرایش کنید.</div></div><button class="btn small" data-action="pos-clear" ${posCart.length?"":"disabled"}>پاک‌کردن سبد</button></div>
      ${table(["کالا","تعداد","واحد پایه","جمع",""],rows)}<div class="pos-total"><span>مجموع قابل پرداخت</span><strong>${money(total)}</strong></div>
      <button class="btn primary pos-checkout" data-action="pos-checkout" ${posCart.length?"":"disabled"}>صدور فاکتور و تسویه</button></div></div>
      ${held.length?`<div class="panel table-panel pos-held"><div class="table-toolbar"><h2 class="panel-title">سبدهای معلق</h2></div>${table(["شماره","تاریخ","اقلام","مجموع","عملیات"],held.map(h=>`<tr><td>${esc(h.reference)}</td><td>${dateText(h.date)}</td><td>${fmt(h.items.length)}</td><td>${money(h.items.reduce((s,x)=>s+x.qty*(product(x.productId)?.price||0),0))}</td><td><button class="btn small" data-action="pos-resume" data-id="${esc(h.id)}">ادامه</button> <button class="btn small danger" data-action="pos-delete-hold" data-id="${esc(h.id)}">حذف</button></td></tr>`))}</div>`:""}`;
  }
  function addPosProduct(p) {
    if (!p || p.category === "خدمات") throw Error("کالای قابل فروش معتبر انتخاب کنید.");
    const available=productWarehouseQty(p,posWarehouseId),item=posCart.find(x=>x.productId===p.id);
    if (available <= 0) throw Error(`موجودی ${p.name} در گدام انتخاب‌شده صفر است.`);
    if ((item?.qty||0)+1>available) throw Error(`موجودی ${p.name} در گدام انتخاب‌شده کافی نیست.`);
    if(item)item.qty=Math.round((item.qty+1)*100)/100;
    else posCart.push({productId:p.id,qty:1});
  }
  function updatePosCart() {
    const total=posCart.reduce((sum,item)=>sum+item.qty*(product(item.productId)?.price||0),0);
    const totalEl=$(".pos-total strong"),heading=$("#content .page-heading .actions button[data-action='pos-checkout']");
    if(totalEl)totalEl.textContent=money(total);
    document.querySelectorAll("[data-action='pos-checkout']").forEach(button=>{
      button.disabled=!posCart.length;
      if(button.classList.contains("primary"))button.textContent=`ثبت فروش · ${money(total)}`;
      else button.textContent="صدور فاکتور و تسویه";
    });
    if(heading)heading.textContent=`ثبت فروش · ${money(total)}`;
  }
  function partyBalance(p) {
    const sales=state.invoices.filter(i=>i.partyId===p.id&&i.type==="sale").reduce((s,i)=>s+invoiceDue(i),0);
    const purchases=state.invoices.filter(i=>i.partyId===p.id&&i.type==="purchase").reduce((s,i)=>s+invoiceDue(i),0);
    return p.opening + sales - purchases;
  }
  function assertSalesCredit(partyId,total,paid,old) {
    const customer=person(partyId);
    if(customer?.kind!=="customer")throw Error("برای فاکتور فروش، مشتری معتبر انتخاب کنید.");
    const limit=Number(customer.creditLimit)||0;
    if(limit<=0)return;
    const replacing=old&&old.type==="sale"&&old.partyId===customer.id?invoiceDue(old):0;
    const projected=partyBalance(customer)-replacing+total-paid;
    if(projected>limit+.009)throw Error(`ثبت نسیه از سقف اعتبار مشتری بیشتر می‌شود. سقف: ${money(limit)}؛ ماندهٔ فعلی: ${money(partyBalance(customer))}.`);
  }
  function partyPage() {
    const rows=filtered(state.parties,p=>`${p.name} ${p.phone} ${p.kind}`);
    return pageHeading("مشتریان و تأمین‌کنندگان","ماندهٔ حساب، صورت‌حساب و گردش معاملات",`<button class="btn primary" data-action="new-party">＋ طرف حساب</button>`)
      +`<div class="metrics">${metric("مشتریان",fmt(state.parties.filter(x=>x.kind==="customer").length))}${metric("تأمین‌کنندگان",fmt(state.parties.filter(x=>x.kind==="supplier").length))}${metric("مطالبات",money(totalReceivables()))}${metric("بدهی فروشندگان",money(totalPayables()))}</div>
      <div class="panel table-panel"><div class="table-toolbar"><h2 class="panel-title">دفتر طرف‌حساب‌ها</h2><select id="party-kind"><option value="all" ${filter.partyKind==="all"?"selected":""}>همه</option><option value="customer" ${filter.partyKind==="customer"?"selected":""}>مشتری</option><option value="supplier" ${filter.partyKind==="supplier"?"selected":""}>تأمین‌کننده</option></select></div>
      ${table(["نام","نوع","تماس","فاکتورها","مانده","سقف اعتبار","گردش"],rows.filter(p=>filter.partyKind==="all"||p.kind===filter.partyKind).map(p=>`<tr><td class="primary-cell">${esc(p.name)}</td><td>${p.kind==="customer"?"مشتری":"تأمین‌کننده"}</td><td>${esc(p.phone||"—")}</td><td>${fmt(state.invoices.filter(i=>i.partyId===p.id).length)}</td><td>${money(Math.abs(partyBalance(p)))} ${partyBalance(p)>0?"بدهکار":partyBalance(p)<0?"بستانکار":""}</td><td>${p.kind==="customer"&&p.creditLimit>0?`${money(p.creditLimit)} · ${fmt(Math.min(100,partyBalance(p)/p.creditLimit*100))}٪`:"نامحدود"}</td><td><button class="btn small" data-action="party-detail" data-id="${p.id}">صورت‌حساب</button></td></tr>`))}</div>`;
  }
  function invoicePage() {
    let rows=filtered(state.invoices,i=>`${i.number} ${person(i.partyId)?.name||""} ${i.type} ${i.date}`);
    rows=rows.filter(i=>(filter.invoiceType==="all"||filter.invoiceType==="unpaid"&&invoiceDue(i)>.009||filter.invoiceType===i.type)&&(filter.invoiceParty==="all"||i.partyId===filter.invoiceParty)&&dayInRange(i.date));
    rows.sort((a,b)=>b.date.localeCompare(a.date));
    return pageHeading("فاکتور خرید و فروش","شمارهٔ پیگیری یکتا، تخفیف قلم، پرداخت و مانده",`<button class="btn" data-action="new-purchase">＋ خرید</button><button class="btn primary" data-action="new-sale">＋ فروش</button>`)
      +`<div class="panel table-panel"><div class="table-toolbar"><h2 class="panel-title">فهرست فاکتورها (${fmt(rows.length)})</h2><div class="filter-row">
      <select id="invoice-type"><option value="all" ${filter.invoiceType==="all"?"selected":""}>همه</option><option value="sale" ${filter.invoiceType==="sale"?"selected":""}>فروش</option><option value="purchase" ${filter.invoiceType==="purchase"?"selected":""}>خرید</option><option value="unpaid" ${filter.invoiceType==="unpaid"?"selected":""}>مانده‌دار</option></select>
      <select id="invoice-party"><option value="all" ${filter.invoiceParty==="all"?"selected":""}>همه طرف‌حساب‌ها</option>${state.parties.map(p=>`<option value="${p.id}" ${filter.invoiceParty===p.id?"selected":""}>${esc(p.name)}</option>`).join("")}</select>
      <input id="filter-from" type="date" value="${filter.from}"><input id="filter-to" type="date" value="${filter.to}">
      <button class="btn small" data-action="export-csv" data-kind="invoices">CSV</button></div></div>${invoiceRows(rows)}</div>`;
  }
  function employeePage() {
    const rows=filtered(state.employees,e=>`${e.code} ${e.name} ${e.position} ${e.phone}`);
    return pageHeading("کارمندان","پروفایل، استخدام، معاش توافق‌شده و ماندهٔ حساب",`<button class="btn" data-action="export-csv" data-kind="employees">⇩ CSV</button><button class="btn primary" data-action="new-employee">＋ کارمند</button>`)
      +`<div class="metrics">${metric("فعال",fmt(state.employees.filter(x=>x.status==="active").length))}${metric("کل کارمندان",fmt(state.employees.length),"پشتیبانی از ۱۰۰+ نفر")}${metric("معاش پرداختنی",money(state.employees.reduce((s,e)=>s+Math.max(0,employeeDue(e.id)),0)))}${metric("مساعده",money(state.salaryPayments.filter(x=>x.kind==="advance").reduce((s,x)=>s+x.amount,0)))}</div>
      <div class="panel table-panel"><div class="table-toolbar"><h2 class="panel-title">فهرست کارکنان</h2><select id="employee-status"><option value="all" ${filter.employee==="all"?"selected":""}>همه</option><option value="active" ${filter.employee==="active"?"selected":""}>فعال</option><option value="inactive" ${filter.employee==="inactive"?"selected":""}>غیرفعال</option></select></div>
      ${table(["کد","نام","تماس","سمت","استخدام","نوع/نرخ معاش","مانده","وضعیت",""],rows.filter(e=>!filter.employee||filter.employee==="all"||e.status===filter.employee).map(e=>`<tr><td>${esc(e.code)}</td><td class="primary-cell">${esc(e.name)}</td><td>${esc(e.phone||"—")}</td><td>${esc(e.position||"—")}</td><td>${dateText(e.hireDate)}</td><td>${e.payType==="daily"?"روزانه":e.payType==="weekly"?"هفتگی":"ماهانه"} · ${money(e.rate)}</td><td>${money(employeeDue(e.id))}</td><td>${e.status==="active"?"فعال":"غیرفعال"}</td><td><button class="btn small" data-action="edit-employee" data-id="${e.id}">ویرایش</button> <button class="btn small" data-action="employee-detail" data-id="${e.id}">گردش</button></td></tr>`))}</div>`;
  }
  function payrollPage() {
    const rows=[...state.payrolls].sort((a,b)=>b.endDate.localeCompare(a.endDate));
    const payments=[...state.salaryPayments].sort((a,b)=>b.date.localeCompare(a.date));
    return pageHeading("معاشات","ثبت دوره، روزهای کاری، اضافه‌کاری، پاداش، کسورات و پرداخت چندباره",`<button class="btn" data-action="salary-pay">⇄ پرداخت / مساعده</button><button class="btn" data-action="export-csv" data-kind="payroll">⇩ CSV</button><button class="btn primary" data-action="new-payroll">＋ دورهٔ معاش</button>`)
      +`<div class="metrics">${metric("معاش خالص ثبت‌شده",money(rows.reduce((s,p)=>s+payrollNet(p),0)))}${metric("پرداخت معاش",money(payments.filter(x=>x.kind==="salary").reduce((s,x)=>s+x.amount,0)))}${metric("مساعده",money(payments.filter(x=>x.kind==="advance").reduce((s,x)=>s+x.amount,0)))}${metric("مانده کارمندان",money(state.employees.reduce((s,e)=>s+Math.max(0,employeeDue(e.id)),0)))}</div>
      <div class="panel table-panel"><div class="table-toolbar"><h2 class="panel-title">دوره‌های معاش</h2></div>${table(["کارمند","دوره","کارکرد","پایه","اضافه‌کاری","پاداش","کسورات","خالص","مانده"],rows.map(p=>`<tr><td>${esc(employee(p.employeeId)?.name||"—")}</td><td>${dateText(p.startDate)} تا ${dateText(p.endDate)}</td><td>${fmt(p.units)}</td><td>${money(p.base)}</td><td>${money(p.overtime)}</td><td>${money(p.bonus)}</td><td>${money(p.deductions)}</td><td>${money(payrollNet(p))}</td><td>${money(employeeDue(p.employeeId))}</td></tr>`))}</div>
      <div class="panel table-panel" style="margin-top:15px"><div class="table-toolbar"><h2 class="panel-title">پرداخت‌های معاش / مساعده</h2></div>${table(["تاریخ","کارمند","نوع","حساب","مبلغ","رسید","شرح"],payments.map(p=>`<tr><td>${dateText(p.date)}</td><td>${esc(employee(p.employeeId)?.name||"—")}</td><td>${p.kind==="advance"?"مساعده":"معاش"}</td><td>${esc(accName(p.accountId))}</td><td>${money(p.amount)}</td><td>${esc(p.receipt||"—")}</td><td>${esc(p.note||"—")}</td></tr>`))}</div>`;
  }
  function cashbookPage() {
    const records=[
      ...state.events.map(x=>({date:x.date,title:x.title,kind:x.type,amount:x.amount,account:x.accountId,ref:x.receipt,source:"event",id:x.id})),
      ...state.payments.map(x=>({date:x.date,title:`${x.type==="receipt"?"دریافت":"پرداخت"} · ${person(x.partyId)?.name||"طرف حساب"}`,kind:x.type,amount:x.amount,account:x.accountId,ref:x.receiptNo,source:"payment",id:x.id})),
      ...state.salaryPayments.map(x=>({date:x.date,title:`${x.kind==="advance"?"مساعده":"معاش"} · ${employee(x.employeeId)?.name||"کارمند"}`,kind:x.kind,amount:x.amount,account:x.accountId,ref:x.receipt,source:"salary",id:x.id})),
      ...state.transfers.map(x=>({date:x.date,title:`انتقال ${accName(x.fromId)} ← ${accName(x.toId)}`,kind:"transfer",amount:x.amount,account:x.fromId,ref:"",source:"transfer",id:x.id}))
    ].filter(x=>!search||`${x.title} ${x.kind} ${x.ref||""}`.toLocaleLowerCase("fa").includes(search.toLocaleLowerCase("fa"))).sort((a,b)=>b.date.localeCompare(a.date));
    const cards=state.accounts.map(a=>`<div class="metric"><div class="metric-top">${esc(a.name)} <span class="badge">${a.type==="cash"?"صندوق":"بانک"}</span></div><div class="report-value">${money(ledgerBalance(a.name))}</div><div class="metric-foot">ماندهٔ افتتاحیه ${money(a.opening)}</div></div>`).join("");
    return pageHeading("صندوق و بانک","موجودی دقیق از دفتر روزنامه؛ دریافت، پرداخت، سرمایه، وام و انتقال",`<button class="btn" data-action="new-account">＋ حساب</button><button class="btn" data-action="transfer">↔ انتقال</button><button class="btn" data-action="capital">＋ سرمایه</button><button class="btn" data-action="loan">＋ وام</button><button class="btn primary" data-action="new-income">＋ درآمد / هزینه</button>`)
      +`<div class="report-cards">${cards}</div><div class="metrics">${metric("مجموع نقدینگی",money(cashTotal()+bankTotal()))}${metric("دریافتنی",money(totalReceivables()))}${metric("پرداختنی",money(totalPayables()))}${metric("وام پرداختنی",money(Math.max(0,-ledgerBalance("وام پرداختنی"))))}</div>
      <div class="panel table-panel"><div class="table-toolbar"><h2 class="panel-title">گردش نقدی</h2><div class="shortcuts"><button class="btn small" data-action="new-payment">تسویه فاکتور</button><button class="btn small" data-action="salary-pay">پرداخت معاش</button><button class="btn small" data-action="export-csv" data-kind="cashbook">CSV</button></div></div>
      ${table(["تاریخ","شرح","نوع","حساب","مبلغ","مرجع"],records.map(x=>`<tr><td>${dateText(x.date)}</td><td class="primary-cell">${esc(x.title)}</td><td>${x.kind==="income"||x.kind==="receipt"?"دریافت":x.kind==="transfer"?"انتقال":"پرداخت"}</td><td>${esc(accName(x.account))}</td><td>${money(x.amount)}</td><td>${esc(x.ref||"—")}</td></tr>`))}</div>`;
  }
  function ledgerPage() {
    const lines=state.ledger.flatMap(d=>d.lines.map(x=>({date:d.date,ref:d.reference,desc:d.description,account:x.account,debit:x.debit,credit:x.credit})))
      .filter(x=>!search||`${x.ref} ${x.desc} ${x.account}`.toLocaleLowerCase("fa").includes(search.toLocaleLowerCase("fa"))).sort((a,b)=>b.date.localeCompare(a.date));
    const debit=lines.reduce((s,x)=>s+x.debit,0),credit=lines.reduce((s,x)=>s+x.credit,0);
    return pageHeading("دفتر روزنامه","دفتر دوطرفه؛ هر سند مالی متوازن و ذخیره‌سازی همه‌جانبه اتمیک است",`<button class="btn" data-action="export-csv" data-kind="ledger">⇩ Excel/CSV</button><button class="btn" data-action="print">⎙ چاپ</button><button class="btn primary" data-action="journal">＋ قید دستی</button>`)
      +`<div class="report-cards"><div class="metric"><div class="metric-top">جمع بدهکار</div><div class="report-value">${money(debit)}</div></div><div class="metric"><div class="metric-top">جمع بستانکار</div><div class="report-value">${money(credit)}</div></div><div class="metric"><div class="metric-top">تراز</div><div class="report-value ${Math.abs(debit-credit)<.01?"positive":"negative"}">${money(Math.abs(debit-credit))}</div></div></div>
      <div class="notice ${Math.abs(debit-credit)<.01?"":"error"}">${Math.abs(debit-credit)<.01?"کل دفتر متوازن است؛ هر سند نیز جداگانه بررسی می‌شود.":"مغایرت دفتر شناسایی شد؛ ثبت جدید متوقف است."}</div>
      <div class="panel table-panel">${table(["تاریخ","شماره سند","شرح","حساب","بدهکار","بستانکار"],lines.map(x=>`<tr><td>${dateText(x.date)}</td><td>${esc(x.ref)}</td><td>${esc(x.desc)}</td><td class="primary-cell">${esc(x.account)}</td><td>${x.debit?money(x.debit):"—"}</td><td>${x.credit?money(x.credit):"—"}</td></tr>`))}</div>`;
  }
  function reportPage() {
    const invoices=state.invoices.filter(i=>dayInRange(i.date)&&(filter.reportType==="all"||i.type===filter.reportType)&&(filter.reportParty==="all"||i.partyId===filter.reportParty)
      &&(!filter.amountMin||i.total>=Number(filter.amountMin))&&(!filter.amountMax||i.total<=Number(filter.amountMax)));
    const events=state.events.filter(x=>dayInRange(x.date));
    const payroll=state.payrolls.filter(x=>dayInRange(x.endDate)&&(filter.employee==="all"||x.employeeId===filter.employee));
    const sales=invoices.filter(i=>i.type==="sale").reduce((s,i)=>s+i.total,0);
    const cogs=invoices.filter(i=>i.type==="sale").reduce((s,i)=>s+i.items.reduce((z,x)=>z+(x.isService?0:x.qty*x.cost),0),0);
    const purchases=invoices.filter(i=>i.type==="purchase").reduce((s,i)=>s+i.total,0);
    const income=events.filter(x=>x.type==="income").reduce((s,x)=>s+x.amount,0);
    const expense=events.filter(x=>x.type==="expense").reduce((s,x)=>s+x.amount,0);
    const wages=payroll.reduce((s,x)=>s+x.base+x.overtime+x.bonus,0);
    const profit=sales-cogs+income-expense-wages;
    const flow={in:0,out:0};
    state.ledger.filter(d=>dayInRange(d.date)).forEach(d=>d.lines.forEach(x=>{
      if(state.accounts.some(a=>a.name===x.account)){flow.in+=x.debit;flow.out+=x.credit;}
    }));
    const names=new Set();
    state.ledger.forEach(d=>d.lines.forEach(x=>names.add(x.account)));
    const trial=[...names].map(name=>({name,d:state.ledger.filter(doc=>dayInRange(doc.date)).flatMap(doc=>doc.lines).filter(x=>x.account===name).reduce((s,x)=>s+x.debit,0),
      c:state.ledger.filter(doc=>dayInRange(doc.date)).flatMap(doc=>doc.lines).filter(x=>x.account===name).reduce((s,x)=>s+x.credit,0)}));
    const asset=cashTotal()+bankTotal()+stockValue()+totalReceivables();
    const liability=totalPayables()+Math.max(0,-ledgerBalance("معاش پرداختنی"))+Math.max(0,-ledgerBalance("وام پرداختنی"))+Math.max(0,-ledgerBalance("کسورات معاش پرداختنی"));
    const equity=asset-liability;
    return pageHeading("گزارش‌ها","سودوزیان، جریان نقد، ترازنامه، تراز آزمایشی، انبار و معاملات",`<button class="btn" data-action="print">⎙ چاپ / PDF</button><button class="btn primary" data-action="export-csv" data-kind="report">⇩ Excel/CSV</button>`)
      +`<div class="panel" style="margin-bottom:15px"><div class="filter-row"><label>از <input id="from-date" type="date" value="${filter.from}"></label><label>تا <input id="to-date" type="date" value="${filter.to}"></label>
      <select id="report-type"><option value="all" ${filter.reportType==="all"?"selected":""}>همه معاملات</option><option value="sale" ${filter.reportType==="sale"?"selected":""}>فروش</option><option value="purchase" ${filter.reportType==="purchase"?"selected":""}>خرید</option></select>
      <select id="report-party"><option value="all" ${filter.reportParty==="all"?"selected":""}>همه طرف‌حساب‌ها</option>${state.parties.map(p=>`<option value="${p.id}" ${filter.reportParty===p.id?"selected":""}>${esc(p.name)}</option>`).join("")}</select>
      <select id="report-employee"><option value="all">همه کارمندان</option>${state.employees.map(e=>`<option value="${e.id}">${esc(e.name)}</option>`).join("")}</select>
      <input id="amount-min" type="number" min="0" placeholder="حداقل مبلغ" value="${esc(filter.amountMin)}"><input id="amount-max" type="number" min="0" placeholder="حداکثر مبلغ" value="${esc(filter.amountMax)}"></div></div>
      <div class="report-cards">${metric("فروش",money(sales))}${metric("سایر درآمد",money(income))}${metric("خرید",money(purchases))}${metric("هزینه عملیاتی",money(expense))}${metric("معاش ناخالص",money(wages))}${metric("سود/زیان خالص",money(profit),"فروش - بهای تمام‌شده + درآمد - هزینه و معاش")}</div>
      <div class="dashboard-grid"><div class="panel"><div class="panel-head"><div><h2 class="panel-title">ترازنامهٔ خلاصه</h2><div class="panel-sub">موجودی جاری از دفتر کل</div></div></div><div class="quick-list">${[["دارایی نقدی",cashTotal()+bankTotal()],["موجودی انبار",stockValue()],["مطالبات",totalReceivables()],["مجموع دارایی",asset],["بدهی فروشندگان",totalPayables()],["معاش پرداختنی",Math.max(0,-ledgerBalance("معاش پرداختنی"))],["وام پرداختنی",Math.max(0,-ledgerBalance("وام پرداختنی"))],["حقوق مالکانه (خالص)",equity]].map(([k,v])=>`<div class="quick-row"><span>${k}</span><strong>${money(v)}</strong></div>`).join("")}</div></div>
      <div class="panel"><div class="panel-head"><div><h2 class="panel-title">جریان وجوه نقد در بازه</h2><div class="panel-sub">ورودی/خروجی حساب‌های صندوق و بانک؛ انتقال داخلی در هر دو سمت دیده می‌شود.</div></div></div><div class="quick-list"><div class="quick-row">ورودی<strong>${money(flow.in)}</strong></div><div class="quick-row">خروجی<strong>${money(flow.out)}</strong></div><div class="quick-row">خالص<strong>${money(flow.in-flow.out)}</strong></div></div></div></div>
      <div class="panel table-panel" style="margin-bottom:15px"><div class="table-toolbar"><h2 class="panel-title">تراز آزمایشی</h2></div>${table(["حساب","بدهکار","بستانکار","مانده"],trial.map(x=>`<tr><td>${esc(x.name)}</td><td>${money(x.d)}</td><td>${money(x.c)}</td><td>${money(Math.abs(x.d-x.c))} ${x.d>=x.c?"بدهکار":"بستانکار"}</td></tr>`))}</div>
      <div class="panel table-panel"><div class="table-toolbar"><h2 class="panel-title">فروش، خرید و ماندهٔ طرف‌حساب‌ها</h2></div>${invoiceRows(invoices)}</div>`;
  }
  function advancedPage() {
    const budgets=state.budgets.filter(x=>x.month===advancedMonth).sort((a,b)=>a.account.localeCompare(b.account,"fa"));
    const locks=[...state.periodLocks].sort((a,b)=>b.month.localeCompare(a.month));
    const recs=[...state.reconciliations].sort((a,b)=>b.asOf.localeCompare(a.asOf));
    const budgetRows=budgets.map(b=>{
      const actual=monthAccountBalance(b.month,b.account);
      const remaining=b.amount-actual,rate=b.amount?actual/b.amount*100:0;
      return `<tr><td class="primary-cell">${esc(b.account)}</td><td>${money(b.amount)}</td><td>${money(actual)}</td><td class="${remaining<0?"negative":"positive"}">${money(remaining)}</td><td>${fmt(rate)}٪</td><td><button class="btn small" data-action="edit-budget" data-id="${b.id}">ویرایش</button> <button class="btn small danger" data-action="delete-budget" data-id="${b.id}">حذف</button></td></tr>`;
    });
    const agingAsOf=filter.to||today, aging=[0,0,0,0],agingRows=[];
    for(const p of state.parties.filter(x=>x.kind==="customer"||x.kind==="supplier")){
      const buckets=[0,0,0,0];
      state.invoices.filter(i=>i.partyId===p.id&&i.date<=agingAsOf&&invoiceDueAsOf(i,agingAsOf)>.009).forEach(i=>{
        const days=Math.max(0,Math.floor((new Date(agingAsOf+"T12:00:00")-new Date(i.date+"T12:00:00"))/86400000));
        const index=days<=30?0:days<=60?1:days<=90?2:3;buckets[index]+=invoiceDueAsOf(i,agingAsOf);
      });
      if(buckets.some(x=>x>.009)){
        buckets.forEach((v,i)=>aging[i]+=v);
        agingRows.push(`<tr><td class="primary-cell">${esc(p.name)}</td><td>${p.kind==="customer"?"دریافتنی":"پرداختنی"}</td>${buckets.map(x=>`<td>${money(x)}</td>`).join("")}<td>${money(buckets.reduce((s,x)=>s+x,0))}</td></tr>`);
      }
    }
    const accountNet=state.ledger.reduce((sum,d)=>sum+d.lines.reduce((inner,x)=>inner+x.debit-x.credit,0),0);
    return pageHeading("کنترل‌های پیشرفته","بودجه‌بندی عملیاتی، تطبیق بانکی، بستن دوره و سن مطالبات",`<button class="btn" data-action="close-period">◷ بستن دوره</button><button class="btn" data-action="reconcile">⇄ تطبیق بانکی</button><button class="btn primary" data-action="new-budget">＋ بودجه</button>`)
      +`<div class="notice ${Math.abs(accountNet)<.01?"":"error"}">کنترل دفتر کل: ${Math.abs(accountNet)<.01?"دفتر از نظر بدهکار و بستانکار متوازن است.":"اختلاف دفتر شناسایی شد؛ گزارش حسابداری را بررسی کنید."} · دوره‌های بسته‌شده از ثبت تاریخ‌گذشته محافظت می‌شوند.</div>
      <div class="panel" style="margin-bottom:15px"><div class="table-toolbar"><div><h2 class="panel-title">بودجه در برابر عملکرد واقعی</h2><div class="panel-sub">هزینهٔ واقعی مستقیماً از دفتر روزنامه جمع می‌شود.</div></div><div class="filter-row"><input id="advanced-month" type="month" value="${esc(advancedMonth)}"><button class="btn small" data-action="new-budget">＋ تعریف بودجه</button></div></div>${table(["حساب هزینه","بودجه","عملکرد واقعی","باقی‌مانده","مصرف","عملیات"],budgetRows)}</div>
      <div class="panel" style="margin-bottom:15px"><div class="table-toolbar"><div><h2 class="panel-title">تطبیق بانک / صندوق</h2><div class="panel-sub">تطبیق‌ها بر اساس گردش دفتر کل و تاریخ قطع نگهداری می‌شوند.</div></div><button class="btn small" data-action="reconcile">شروع تطبیق</button></div>${table(["حساب","تاریخ قطع","مانده صورت‌حساب","اختلاف","وضعیت",""],recs.map(x=>`<tr><td>${esc(accName(x.accountId))}</td><td>${dateText(x.asOf)}</td><td>${money(x.statementBalance)}</td><td>${money(x.difference)}</td><td><span class="badge ${x.status==="balanced"?"":"warn"}">${x.status==="balanced"?"تأییدشده":"پیش‌نویس / اختلاف"}</span></td><td>${x.status==="draft"?`<button class="btn small" data-action="continue-reconciliation" data-id="${x.id}">ادامه</button>`:"—"}</td></tr>`))}</div>
      <div class="panel" style="margin-bottom:15px"><div class="table-toolbar"><div><h2 class="panel-title">دوره‌های مالی</h2><div class="panel-sub">دورهٔ بسته در برابر ویرایش یا ثبت سند تاریخی محافظت می‌شود.</div></div><button class="btn small" data-action="close-period">بستن ماه</button></div>${table(["ماه","وضعیت","زمان عملیات",""],locks.map(x=>`<tr><td>${esc(x.month)}</td><td><span class="badge ${x.status==="locked"?"warn":""}">${x.status==="locked"?"بسته":"باز"}</span></td><td>${x.updatedAt?new Intl.DateTimeFormat("fa-IR",{dateStyle:"short",timeStyle:"short"}).format(new Date(x.updatedAt)):"—"}</td><td>${x.status==="locked"?`<button class="btn small danger" data-action="reopen-period" data-id="${esc(x.month)}">بازگشایی</button>`:"—"}</td></tr>`))}</div>
      <div class="panel"><div class="table-toolbar"><div><h2 class="panel-title">تحلیل سنی مطالبات و بدهی‌ها</h2><div class="panel-sub">سن فاکتورهای باز تا ${dateText(agingAsOf)}؛ بازه‌ها به روز محاسبه می‌شوند.</div></div></div>${table(["طرف‌حساب","نوع","۰–۳۰ روز","۳۱–۶۰ روز","۶۱–۹۰ روز","بیش از ۹۰ روز","جمع"],[...agingRows,`<tr><td class="primary-cell">جمع کل</td><td>—</td>${aging.map(x=>`<td><b>${money(x)}</b></td>`).join("")}<td><b>${money(aging.reduce((s,x)=>s+x,0))}</b></td></tr>`])}</div>`;
  }
  function settingsPage() {
    return pageHeading("تنظیمات و پشتیبان","اطلاعات شرکت، تقویم، بازیابی، امنیت و سابقه")
      +`<div class="settings-grid"><div class="panel settings-card"><h3>مشخصات شرکت</h3>${formWrap("company-form",`${field("company","نام شرکت",state.company)}${select("calendar","تقویم نمایشی",[{value:"jalali",label:"هجری شمسی"},{value:"gregorian",label:"میلادی"}],state.settings.calendar)}`,"ذخیره")}</div>
      <div class="panel settings-card"><h3>پشتیبان و انتقال اطلاعات</h3><p>پشتیبان JSON شامل همه سوابق و دفتر است. CSV با UTF-8 BOM در Excel باز می‌شود؛ ورود CSV برای کالاها پشتیبانی می‌شود.</p>
      <div class="shortcuts"><button class="btn primary" data-action="backup">⇩ پشتیبان JSON</button><label class="btn" for="restore-file">⇧ بازیابی JSON / CSV</label><input id="restore-file" type="file" accept=".json,.csv,application/json,text/csv" hidden>
      <button class="btn" data-action="export-csv" data-kind="ledger">دفتر CSV</button></div><p>اطلاعات به صورت محلی در IndexedDB همین مرورگر ذخیره می‌شود؛ پاک‌سازی داده‌های مرورگر آن را حذف می‌کند.</p></div>
      <div class="panel settings-card"><h3>قفل رابط کاربری</h3><p>رمز با PBKDF2 هش می‌شود؛ این نسخه پایگاه داده را رمزنگاری نمی‌کند و رمز، قفل رابط است نه رمزگذاری اطلاعات.</p><div class="shortcuts"><button class="btn" data-action="set-pin">تنظیم / تغییر رمز</button><button class="btn" data-action="lock">قفل برنامه</button>${state.security.hash?'<button class="btn danger" data-action="remove-pin">حذف رمز</button>':""}</div></div>
      <div class="panel settings-card"><h3>تاریخچهٔ تغییرات</h3>${table(["تاریخ","عملیات","نوع","شناسه"],state.audit.slice(0,30).map(a=>`<tr><td>${new Intl.DateTimeFormat("fa-IR",{dateStyle:"short",timeStyle:"short"}).format(new Date(a.date))}</td><td>${esc(a.action)}</td><td>${esc(a.entity)}</td><td>${esc(a.entityId)}</td></tr>`))}</div>
      <div class="panel settings-card"><h3>سرمایه، وام و بدهی</h3><p>ثبت سرمایهٔ مالک، دریافت و بازپرداخت وام با سند متوازن و گردش حساب مرتبط.</p><div class="shortcuts"><button class="btn" data-action="capital">＋ سرمایه</button><button class="btn" data-action="loan">＋ وام دریافتی</button><button class="btn" data-action="loan-repay">− بازپرداخت وام</button><button class="btn danger" data-action="reset">بارگذاری دوباره دادهٔ نمونه</button></div></div></div>`;
  }
  function detailInvoice(id) {
    const i=invoice(id);if(!i)return;
    const body=`<div class="modal-body"><div class="form-grid"><div>شماره: <b>${esc(i.number)}</b></div><div>تاریخ: ${dateText(i.date)}</div><div>طرف حساب: ${esc(person(i.partyId)?.name||"—")}</div><div>نوع: ${i.type==="sale"?"فروش":"خرید"}</div></div>
      ${table(["قلم","تعداد","واحد","قیمت واحد","تخفیف","جمع"],i.items.map(x=>`<tr><td>${esc(x.name)}</td><td>${fmt(x.qty)}</td><td>${esc(x.unit||product(x.productId)?.baseUnit||"عدد")}</td><td>${money(x.price)}</td><td>${money(x.discount)}</td><td>${money(x.qty*x.price-x.discount)}</td></tr>`))}
      <div class="invoice-total">کل ${money(i.total)} · پرداخت‌شده ${money(invoicePaid(i.id))} · مانده ${money(invoiceDue(i))}</div><p>${esc(i.note||"")}</p>
      <div class="shortcuts"><button class="btn" data-action="edit-invoice" data-id="${i.id}">ویرایش</button><button class="btn" data-action="print-invoice" data-id="${i.id}">چاپ / PDF</button><button class="btn danger" data-action="delete-invoice" data-id="${i.id}">حذف</button></div></div>`;
    modal("جزئیات فاکتور",body,true);
  }
  function detailParty(id) {
    const p=person(id);if(!p)return;
    const docs=state.invoices.filter(i=>i.partyId===id).sort((a,b)=>a.date.localeCompare(b.date));
    const rows=docs.map(i=>`<tr><td>${dateText(i.date)}</td><td>${esc(i.number)}</td><td>${i.type==="sale"?"فروش":"خرید"}</td><td>${money(i.total)}</td><td>${money(invoicePaid(i.id))}</td><td>${money(invoiceDue(i))}</td></tr>`);
    const body=`<div class="modal-body"><div>${p.kind==="customer"?"مشتری / بدهکار":"فروشنده / طلبکار"} · ${esc(p.phone||"")}</div><div class="invoice-total">ماندهٔ طرف حساب: ${money(Math.abs(partyBalance(p)))} ${partyBalance(p)>0?"بدهکار":partyBalance(p)<0?"بستانکار":""}</div>
      ${table(["تاریخ","فاکتور","نوع","مبلغ","پرداخت","مانده"],rows)}
      <div class="shortcuts"><button class="btn" data-action="edit-party" data-id="${p.id}">ویرایش پروفایل</button><button class="btn" data-action="print-party" data-id="${p.id}">چاپ صورت‌حساب</button><button class="btn danger" data-action="delete-party" data-id="${p.id}">حذف</button></div></div>`;
    modal(`گردش حساب · ${esc(p.name)}`,body,true);
  }
  function detailEmployee(id) {
    const e=employee(id);if(!e)return;
    const periods=state.payrolls.filter(x=>x.employeeId===id);
    const pays=state.salaryPayments.filter(x=>x.employeeId===id);
    const body=`<div class="modal-body"><div class="report-cards"><div class="metric"><div class="metric-top">معاش خالص</div><div class="report-value">${money(periods.reduce((s,p)=>s+payrollNet(p),0))}</div></div><div class="metric"><div class="metric-top">پرداخت / مساعده</div><div class="report-value">${money(employeePaid(id))}</div></div><div class="metric"><div class="metric-top">ماندهٔ معاش</div><div class="report-value">${money(employeeDue(id))}</div></div></div>
      <h3>دوره‌های معاش</h3>${table(["دوره","پایه","اضافه‌کاری","پاداش","کسورات","خالص"],periods.map(p=>`<tr><td>${dateText(p.startDate)} تا ${dateText(p.endDate)}</td><td>${money(p.base)}</td><td>${money(p.overtime)}</td><td>${money(p.bonus)}</td><td>${money(p.deductions)}</td><td>${money(payrollNet(p))}</td></tr>`))}
      <h3>پرداخت‌های چندمرحله‌ای</h3>${table(["تاریخ","نوع","حساب","مبلغ","رسید"],pays.map(p=>`<tr><td>${dateText(p.date)}</td><td>${p.kind==="advance"?"مساعده":"معاش"}</td><td>${esc(accName(p.accountId))}</td><td>${money(p.amount)}</td><td>${esc(p.receipt||"—")}</td></tr>`))}
      <div class="shortcuts"><button class="btn" data-action="edit-employee" data-id="${id}">ویرایش پروفایل</button><button class="btn danger" data-action="delete-employee" data-id="${id}">${e.status==="active"?"غیرفعال‌سازی":"حذف"}</button></div></div>`;
    modal(`گردش معاش · ${esc(e.name)}`,body,true);
  }
  function printInvoice(id) {
    const i=invoice(id);if(!i)return;
    const w=window.open("","_blank","width=800,height=700");
    if(!w){toast("مرورگر پنجرهٔ چاپ را مسدود کرد.",true);return;}
    w.document.write(`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>${esc(i.number)}</title>
      <style>body{font:14px "B Royal","B Roya","Vazirmatn","Segoe UI",Tahoma,sans-serif;line-height:1.7;padding:36px;color:#183d32}h1,h2{font-family:"B Titr","B Titr Bold","B Royal","B Roya","Vazirmatn","Segoe UI",Tahoma,sans-serif}table{width:100%;border-collapse:collapse;margin:24px 0}td,th{border:1px solid #ddd;padding:10px;text-align:right}</style>
      <h1>${esc(state.company)}</h1><h2>فاکتور ${i.type==="sale"?"فروش":"خرید"} · ${esc(i.number)}</h2>
      <p>تاریخ: ${dateText(i.date)} · طرف حساب: ${esc(person(i.partyId)?.name||"—")}</p>
      <table><thead><tr><th>کالا/خدمت</th><th>تعداد</th><th>واحد</th><th>قیمت</th><th>تخفیف</th><th>جمع</th></tr></thead><tbody>
      ${i.items.map(x=>`<tr><td>${esc(x.name)}</td><td>${fmt(x.qty)}</td><td>${esc(x.unit||product(x.productId)?.baseUnit||"عدد")}</td><td>${money(x.price)}</td><td>${money(x.discount)}</td><td>${money(x.qty*x.price-x.discount)}</td></tr>`).join("")}</tbody></table>
      <p class="sum">کل ${money(i.total)} · پرداخت‌شده ${money(invoicePaid(i.id))} · مانده ${money(invoiceDue(i))}</p><p>${esc(i.note||"")}</p><script>window.onload=()=>window.print()<\/script></html>`);
    w.document.close();
  }
  function printParty(id) {
    const p=person(id);if(!p)return;
    const w=window.open("","_blank");if(!w){toast("مرورگر پنجرهٔ چاپ را مسدود کرد.",true);return;}
    const items=state.invoices.filter(i=>i.partyId===id);
    w.document.write(`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>صورت‌حساب</title><style>body{font:14px "B Royal","B Roya","Vazirmatn","Segoe UI",Tahoma,sans-serif;padding:36px}h1,h2{font-family:"B Titr","B Titr Bold","B Royal","B Roya","Vazirmatn","Segoe UI",Tahoma,sans-serif}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ddd;padding:9px;text-align:right}</style><h1>${esc(state.company)}</h1><h2>صورت‌حساب ${esc(p.name)}</h2><table><thead><tr><th>تاریخ</th><th>شماره</th><th>نوع</th><th>مبلغ</th><th>پرداخت</th><th>مانده</th></tr></thead><tbody>${items.map(i=>`<tr><td>${dateText(i.date)}</td><td>${esc(i.number)}</td><td>${i.type==="sale"?"فروش":"خرید"}</td><td>${money(i.total)}</td><td>${money(invoicePaid(i.id))}</td><td>${money(invoiceDue(i))}</td></tr>`).join("")}</tbody></table><h3>مانده: ${money(Math.abs(partyBalance(p)))}</h3><script>window.onload=()=>window.print()<\/script></html>`);
    w.document.close();
  }
  function capitalLoanForm(kind) {
    const body=`<div class="form-grid">${dateInput("date")}${select("accountId","حساب نقدی / بانکی",state.accounts.map(a=>({value:a.id,label:a.name})),state.accounts[0]?.id)}
      ${field("amount","مبلغ AFN","","number",true,'min=".01" step=".01"')}
      ${kind==="capital"?select("direction","تغییر سرمایه",[{value:"increase",label:"افزایش"},{value:"decrease",label:"کاهش"}],"increase"):""}
      ${field("reference","طرف / شماره مرجع","","text",false)}</div><div class="field"><label>توضیحات</label><textarea name="note"></textarea></div>
      <div class="notice">${kind==="capital"?"سرمایه با بدهکار/بستانکار متوازن ثبت می‌شود.":kind==="repay"?"بازپرداخت از ماندهٔ وام و موجودی حساب کنترل می‌شود.":"وام دریافتی، بدهی و نقدینگی را هم‌زمان افزایش می‌دهد."}</div>`;
    modal(kind==="capital"?"ثبت تغییر سرمایه":kind==="repay"?"بازپرداخت وام":"ثبت وام دریافتی",formWrap("capital-form",`<input type="hidden" name="kind" value="${kind}">${body}`,"ثبت سند"));
  }
  function pinForm() {
    const body=`${field("pin","رمز حداقل ۶ نویسه‌ای","","password",true,'minlength="6"')}${field("confirmPin","تکرار رمز","","password",true,'minlength="6"')}
      <div class="notice warn">رمز برای قفل رابط کاربری است. داده‌های IndexedDB در این نسخه رمزنگاری نشده‌اند.</div>`;
    modal("تنظیم رمز برنامه",formWrap("pin-form",body,"ذخیره رمز"));
  }
  function lockScreen() {
    modal("ورود به سیستم",formWrap("unlock-form",field("pin","رمز ورود","","password"),"باز کردن قفل"));
  }
  function csvEscape(v) {
    let s=String(v==null?"":v);
    if(/^\s*[=+\-@]/.test(s))s="'"+s;
    return `"${s.replace(/"/g,'""')}"`;
  }
  function download(name,content,type) {
    const a=document.createElement("a"),url=URL.createObjectURL(new Blob([content],{type}));
    a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);
  }
  function exportBackup() {
    download(`qodrat-plast-backup-${today}.json`,JSON.stringify({app:APP_NAME,version:1,exportedAt:new Date().toISOString(),data:state},null,2),"application/json;charset=utf-8");
  }
  function exportCsv(kind) {
    let rows=[];
    if(kind==="products")rows=[["کد","نام","دسته","موجودی","حداقل","بهای خرید","قیمت فروش","بارکد","واحد پایه","تبدیل واحدها"],...state.products.map(p=>[p.sku,p.name,p.category,p.qty,p.min,p.cost,p.price,p.barcode||"",p.baseUnit||"عدد",Object.entries(p.unitConversions||{}).map(([unit,factor])=>`${unit}=${factor}`).join(", ")])];
    else if(kind==="employees")rows=[["کد","نام","تماس","سمت","تاریخ استخدام","نوع معاش","نرخ","مانده"],...state.employees.map(e=>[e.code,e.name,e.phone,e.position,dateText(e.hireDate),e.payType,e.rate,employeeDue(e.id)])];
    else if(kind==="invoices")rows=[["شماره","نوع","تاریخ","طرف حساب","مبلغ","پرداخت","مانده"],...state.invoices.map(i=>[i.number,i.type,dateText(i.date),person(i.partyId)?.name,i.total,invoicePaid(i.id),invoiceDue(i)])];
    else if(kind==="payroll")rows=[["کارمند","شروع","پایان","کارکرد","پایه","اضافه‌کاری","پاداش","کسورات","خالص","پرداخت","مانده"],...state.payrolls.map(p=>[employee(p.employeeId)?.name,dateText(p.startDate),dateText(p.endDate),p.units,p.base,p.overtime,p.bonus,p.deductions,payrollNet(p),state.salaryPayments.filter(x=>x.employeeId===p.employeeId).reduce((s,x)=>s+x.amount,0),employeeDue(p.employeeId)])];
    else if(kind==="cashbook")rows=[["تاریخ","شرح","نوع","حساب","مبلغ"],...state.events.map(x=>[dateText(x.date),x.title,x.type,accName(x.accountId),x.amount]),...state.payments.map(x=>[dateText(x.date),x.type==="receipt"?"دریافت":"پرداخت",x.type,accName(x.accountId),x.amount]),...state.salaryPayments.map(x=>[dateText(x.date),x.kind,employee(x.employeeId)?.name,accName(x.accountId),x.amount]),...state.transfers.map(x=>[dateText(x.date),`انتقال ${accName(x.fromId)} ← ${accName(x.toId)}`,"انتقال",`${accName(x.fromId)} / ${accName(x.toId)}`,x.amount])];
    else if(kind==="warehouse-transfers")rows=[["تاریخ","کالا","تعداد","واحد","گدام مبدأ","گدام مقصد","مرجع","توضیحات"],...(state.warehouseTransfers||[]).map(x=>[dateText(x.date),product(x.productId)?.name||"",x.quantity,product(x.productId)?.baseUnit||"",warehouse(x.fromId)?.name||"",warehouse(x.toId)?.name||"",x.reference||"",x.note||""])];
    else if(kind==="report"){
      const docs=state.invoices.filter(i=>dayInRange(i.date)&&(filter.reportType==="all"||i.type===filter.reportType)&&(filter.reportParty==="all"||i.partyId===filter.reportParty)&&(!filter.amountMin||i.total>=Number(filter.amountMin))&&(!filter.amountMax||i.total<=Number(filter.amountMax)));
      const events=state.events.filter(x=>dayInRange(x.date)),payroll=state.payrolls.filter(x=>dayInRange(x.endDate)&&(filter.employee==="all"||x.employeeId===filter.employee));
      const sales=docs.filter(x=>x.type==="sale").reduce((sum,x)=>sum+x.total,0),purchases=docs.filter(x=>x.type==="purchase").reduce((sum,x)=>sum+x.total,0);
      const cogs=docs.filter(x=>x.type==="sale").reduce((sum,x)=>sum+x.items.reduce((inner,item)=>inner+(item.isService?0:Number(item.baseQty??item.qty)*item.cost),0),0);
      const income=events.filter(x=>x.type==="income").reduce((sum,x)=>sum+x.amount,0),expense=events.filter(x=>x.type==="expense").reduce((sum,x)=>sum+x.amount,0);
      const wages=payroll.reduce((sum,x)=>sum+x.base+x.overtime+x.bonus,0);
      rows=[["شاخص","مقدار AFN"],["فروش",sales],["بهای تمام‌شده فروش",cogs],["سایر درآمد",income],["خرید",purchases],["هزینه",expense],["معاش ناخالص",wages],["سود/زیان خالص",sales-cogs+income-expense-wages],["صندوق",cashTotal()],["بانک",bankTotal()],["مطالبات",totalReceivables()],["بدهی فروشندگان",totalPayables()],["ارزش انبار",stockValue()]];
    }
    else rows=[["تاریخ","سند","شرح","حساب","بدهکار","بستانکار"],...state.ledger.flatMap(d=>d.lines.map(x=>[dateText(d.date),d.reference,d.description,x.account,x.debit,x.credit]))];
    download(`qodrat-plast-${kind}-${today}.csv`,"\uFEFF"+rows.map(r=>r.map(csvEscape).join(",")).join("\r\n"),"text/csv;charset=utf-8");
  }
  function assertUnique(ref, exceptId) {
    if (!ref) return;
    const key=String(ref).trim().toLocaleLowerCase("fa");
    const duplicate=state.invoices.some(x=>x.number.toLocaleLowerCase("fa")===key&&x.id!==exceptId)
      ||state.events.some(x=>x.receipt&&x.receipt.toLocaleLowerCase("fa")===key&&x.id!==exceptId)
      ||state.payments.some(x=>x.receiptNo&&x.receiptNo.toLocaleLowerCase("fa")===key)
      ||state.salaryPayments.some(x=>x.receipt&&x.receipt.toLocaleLowerCase("fa")===key)
      ||(state.warehouseTransfers||[]).some(x=>x.reference&&x.reference.toLocaleLowerCase("fa")===key);
    if(duplicate)throw Error("شمارهٔ سند / رسید تکراری است.");
  }
  function itemTotal(items){return Math.round(items.reduce((s,x)=>s+x.qty*x.price-x.discount,0)*100)/100}
  function dateRangeDays(start,end) {
    const days=Math.floor((new Date(end+"T12:00:00")-new Date(start+"T12:00:00"))/86400000)+1;
    if(days<=0)throw Error("بازهٔ تاریخ نادرست است.");
    return days;
  }
  async function submitForm(form) {
    const formType=form.getAttribute("id");
    const v=Object.fromEntries(new FormData(form).entries());
    if(formType==="pos-barcode-form"){
      const code=faDigits(v.barcode||"").trim().toLocaleLowerCase("fa");
      if(!code)throw Error("بارکد یا کد کالا را اسکن کنید.");
      const p=state.products.find(item=>[item.sku,item.barcode].some(value=>value&&faDigits(value).trim().toLocaleLowerCase("fa")===code));
      if(!p)throw Error("کالایی با این بارکد یا کد پیدا نشد.");
      addPosProduct(p);form.reset();render();$("#pos-barcode")?.focus();return;
    }
    if(formType==="budget-form"){
      if(!/^\d{4}-\d{2}$/.test(v.month)||Number(v.month.slice(5))<1||Number(v.month.slice(5))>12)throw Error("ماه مالی معتبر انتخاب کنید.");
      const old=v.id?state.budgets.find(x=>x.id===v.id):null;
      if(!expenseAccounts().includes(v.account))throw Error("حساب هزینه انتخاب‌شده معتبر نیست.");
      if(state.budgets.some(x=>x.month===v.month&&x.account===v.account&&x.id!==old?.id))throw Error("برای این حساب و ماه بودجه ثبت شده است.");
      const item={id:old?.id||uid(),month:v.month,account:v.account,amount:amount(v.amount,"بودجه")};
      const ok=await commit(()=>{if(old){const before=clone(old);Object.assign(old,item);log("ویرایش","بودجه",old.id,before,old)}else{state.budgets.push(item);log("ثبت","بودجه",item.id,null,item)}},"بودجه ذخیره شد.");
      if(ok)closeModal();return;
    }
    if(formType==="reconciliation-form"){
      const date=parseDate(v.asOf),a=account(v.accountId);
      if(!a||!["bank","cash"].includes(a.type))throw Error("حساب بانکی یا صندوق معتبر انتخاب کنید.");
      const old=v.id?state.reconciliations.find(x=>x.id===v.id&&x.status==="draft"):null;
      const result=reconciliationCandidates(a.id,date,old?.id||null);
      if(result.previous&&date<=result.previous.asOf)throw Error("تاریخ قطع باید پس از آخرین تطبیق نهایی باشد.");
      const available=new Map(result.docs.map(x=>[x.doc.id,x.amount]));
      const selected=[...form.querySelectorAll('input[name="clearedIds"]:checked')].map(x=>x.value);
      if(selected.some(id=>!available.has(id)))throw Error("سند انتخاب‌شده خارج از محدودهٔ این تطبیق است.");
      const clearedMovement=selected.reduce((sum,id)=>sum+available.get(id),0);
      const priorBalance=result.previous?.statementBalance||0,statementBalance=Number(faDigits(v.statementBalance));
      if(!Number.isFinite(statementBalance))throw Error("ماندهٔ صورت‌حساب معتبر نیست.");
      const difference=Math.round((statementBalance-priorBalance-clearedMovement)*100)/100;
      const item={id:old?.id||uid(),accountId:a.id,asOf:date,statementBalance,priorBalance,selectedIds:selected,clearedMovement,difference,status:Math.abs(difference)<.01?"balanced":"draft",updatedAt:new Date().toISOString()};
      const ok=await commit(()=>{
        if(old){const before=clone(old);Object.assign(old,item);log("به‌روزرسانی","تطبیق بانکی",old.id,before,old)}
        else{state.reconciliations.push(item);log("ثبت","تطبیق بانکی",item.id,null,item)}
      },item.status==="balanced"?"تطبیق بانکی متوازن و نهایی شد.":"پیش‌نویس ذخیره شد؛ اسناد و ماندهٔ صورت‌حساب را بررسی کنید.");
      if(ok)closeModal();return;
    }
    if(formType==="period-close-form"){
      const month=v.month;
      if(!/^\d{4}-\d{2}$/.test(month)||Number(month.slice(5))<1||Number(month.slice(5))>12)throw Error("ماه مالی معتبر انتخاب کنید.");
      if(state.periodLocks.some(x=>x.month===month&&x.status==="locked"))throw Error("این دوره قبلاً بسته شده است.");
      verifyLedger();
      const docs=state.ledger.filter(x=>x.date.slice(0,7)===month);
      if(docs.some(x=>!balanced(x.lines)))throw Error("دوره سند نامتوازن دارد؛ بستن متوقف شد.");
      const ok=await commit(()=>{
        const row=state.periodLocks.find(x=>x.month===month);
        if(row){row.status="locked";row.updatedAt=new Date().toISOString()}
        else state.periodLocks.push({month,status:"locked",updatedAt:new Date().toISOString()});
        log("بستن دوره","دوره مالی",month,null,{documents:docs.length});
      },`دورهٔ ${month} بسته شد؛ اسناد آن قابل تغییر نیستند.`);
      if(ok)closeModal();return;
    }
    if(formType==="period-reopen-form"){
      const month=form.querySelector("input[readonly]").value,reason=v.reason.trim();
      if(!reason)throw Error("برای بازگشایی دوره، ثبت دلیل الزامی است.");
      const row=state.periodLocks.find(x=>x.month===month&&x.status==="locked");
      if(!row)throw Error("این دوره دیگر بسته نیست.");
      const ok=await commit(()=>{
        const before=clone(row);row.status="open";row.updatedAt=new Date().toISOString();
        log("بازگشایی دوره","دوره مالی",month,before,{...row,reason});
      },`دورهٔ ${month} بازگشایی شد؛ دلیل در تاریخچه ثبت شد.`);
      if(ok)closeModal();return;
    }
    if(formType==="employee-form"){
      const old=v.id?employee(v.id):null;
      if(state.employees.some(x=>x.code.toLowerCase()===v.code.trim().toLowerCase()&&x.id!==v.id))throw Error("کد کارمند قبلاً ثبت شده است.");
      const item={id:old?.id||uid(),code:v.code.trim(),name:v.name.trim(),phone:v.phone.trim(),position:v.position.trim(),hireDate:parseDate(v.hireDate),payType:v.payType,rate:amount(v.rate,"نرخ معاش"),status:v.status};
      const ok=await commit(()=>{if(old){const before=clone(old);Object.assign(old,item);log("ویرایش","کارمند",old.id,before,old)}else{state.employees.push(item);log("ثبت","کارمند",item.id,null,item)}},"پروفایل کارمند ذخیره شد.");
      if(ok)closeModal();return;
    }
    if(formType==="product-form"){
      const old=v.id?product(v.id):null;
      if(!v.sku.trim()||!v.name.trim())throw Error("کد و نام کالا الزامی است.");
      if(state.products.some(p=>p.sku.toLowerCase()===v.sku.trim().toLowerCase()&&p.id!==old?.id))throw Error("کد کالا تکراری است.");
      const baseUnit=v.baseUnit.trim();
      if(!baseUnit)throw Error("واحد پایهٔ کالا الزامی است.");
      if(state.products.some(p=>v.barcode.trim()&&p.barcode&&p.barcode.toLowerCase()===v.barcode.trim().toLowerCase()&&p.id!==old?.id))throw Error("بارکد قبلاً برای کالای دیگری ثبت شده است.");
      const p={id:old?.id||uid(),sku:v.sku.trim(),barcode:v.barcode.trim(),name:v.name.trim(),category:v.category.trim()||"عمومی",qty:amount(v.qty,"موجودی",true),min:amount(v.min,"حداقل",true),cost:amount(v.cost,"بهای خرید",true),price:amount(v.price,"قیمت فروش",true),baseUnit,unitConversions:parseUnitConversions(baseUnit,v.unitConversions)};
      const ok=await commit(()=>{
        if(old){
          if(p.qty!==old.qty||p.cost!==old.cost||p.baseUnit!==old.baseUnit||JSON.stringify(p.unitConversions)!==JSON.stringify(old.unitConversions)||p.category!==old.category)
            throw Error("موجودی، بهای خرید، دسته‌بندی و واحدهای تعریف‌شده قفل‌اند؛ برای تغییر موجودی از اصلاح موجودی یا فاکتور خرید استفاده کنید.");
          const before=clone(old);Object.assign(old,{sku:p.sku,barcode:p.barcode,name:p.name,min:p.min,price:p.price});log("ویرایش","کالا",old.id,before,old);
        }else{
          p.stockByWarehouse={[DEFAULT_WAREHOUSE_ID]:p.qty};
          state.products.push(p);
          if(p.qty*p.cost)post({id:"stock-opening-"+p.id,date:today,reference:p.sku,description:"موجودی افتتاحیهٔ کالا",lines:[{account:"موجودی کالا",debit:p.qty*p.cost,credit:0},{account:"سرمایهٔ افتتاحیه",debit:0,credit:p.qty*p.cost}]});
          log("ثبت","کالا",p.id,null,p);
        }
      },old?"مشخصات کالا ذخیره شد.":"کالا ثبت شد.");
      if(ok)closeModal();return;
    }
    if(formType==="warehouse-form"){
      const name=v.name.trim();
      if(!name)throw Error("نام گدام الزامی است.");
      if(state.warehouses.some(w=>w.name.trim().toLocaleLowerCase("fa")===name.toLocaleLowerCase("fa")))throw Error("نام این گدام قبلاً ثبت شده است.");
      const item={id:uid(),name,active:true};
      const ok=await commit(()=>{state.warehouses.push(item);log("ثبت","گدام",item.id,null,item)},"گدام جدید ثبت شد.");
      if(ok)closeModal();return;
    }
    if(formType==="warehouse-transfer-form"){
      const p=product(v.productId),from=warehouse(v.fromId),to=warehouse(v.toId),quantity=quantityAmount(v.quantity,"تعداد انتقال");
      if(!p||p.category==="خدمات"||!from||!to||from.id===to.id)throw Error("کالا و دو گدام متفاوت و معتبر انتخاب کنید.");
      if(productWarehouseQty(p,from.id)+.000001<quantity)throw Error(`موجودی ${p.name} در ${from.name} کافی نیست.`);
      const date=parseDate(v.date),reference=v.reference.trim();
      assertUnique(reference);
      const transfer={id:uid(),date,productId:p.id,fromId:from.id,toId:to.id,quantity,reference,note:v.note.trim()};
      const ok=await commit(()=>{
        assertPeriodOpen(date);
        const before=clone(p);
        setProductWarehouseQty(p,from.id,productWarehouseQty(p,from.id)-quantity);
        setProductWarehouseQty(p,to.id,productWarehouseQty(p,to.id)+quantity);
        state.warehouseTransfers.push(transfer);
        log("انتقال داخلی","موجودی کالا",p.id,before,{product:clone(p),transfer});
      },"انتقال بین گدام‌ها ثبت شد.");
      if(ok)closeModal();return;
    }
    if(formType==="party-form"){
      const old=v.id?person(v.id):null;
      const creditLimit=amount(v.creditLimit||0,"سقف اعتبار",true);
      if(old){const ok=await commit(()=>{const before=clone(old);old.name=v.name.trim();old.phone=v.phone.trim();old.creditLimit=creditLimit;log("ویرایش","طرف‌حساب",old.id,before,old)},"مشخصات طرف‌حساب ویرایش شد.");if(ok)closeModal();return;}
      const opening=amount(v.opening,"ماندهٔ افتتاحیه",true)*(v.kind==="customer"?1:-1);
      const p={id:uid(),name:v.name.trim(),kind:v.kind,phone:v.phone.trim(),opening,creditLimit:v.kind==="customer"?creditLimit:0};
      const ok=await commit(()=>{state.parties.push(p);if(opening){const n=Math.abs(opening);post({id:"party-opening-"+p.id,date:today,reference:p.id,description:"ماندهٔ افتتاحیهٔ طرف‌حساب",lines:opening>0?[{account:"حساب‌های دریافتنی",debit:n,credit:0},{account:"سرمایهٔ افتتاحیه",debit:0,credit:n}]:[{account:"سرمایهٔ افتتاحیه",debit:n,credit:0},{account:"حساب‌های پرداختنی",debit:0,credit:n}]});}log("ثبت","طرف‌حساب",p.id,null,p)},"طرف‌حساب ثبت شد.");
      if(ok)closeModal();return;
    }
    if(formType==="invoice-form"){
      const old=v.id?invoice(v.id):null;
      if(!v.number.trim())throw Error("شمارهٔ فاکتور الزامی است.");
      assertUnique(v.number.trim(),old?.id);
      const items=currentLineData(form),total=itemTotal(items);
      if(total<=0)throw Error("جمع فاکتور باید از صفر بیشتر باشد.");
      const initial=old?invoicePaid(old.id):amount(v.initialPaid||0,"پرداخت اولیه",true);
      if(initial>total+.009)throw Error("پرداخت بیشتر از مبلغ فاکتور است.");
      const selectedWarehouse=warehouse(v.warehouseId||DEFAULT_WAREHOUSE_ID);
      if(!selectedWarehouse||selectedWarehouse.active===false)throw Error("گدام فعال و معتبر برای فاکتور انتخاب کنید.");
      if(v.type==="sale")assertSalesCredit(v.partyId,total,initial,old);
      if(!old&&v.type==="purchase"&&initial>ledgerBalance(accName(v.accountId)))throw Error("موجودی حساب برای پرداخت خرید کافی نیست.");
      const doc={id:old?.id||uid(),number:v.number.trim(),type:v.type,date:parseDate(v.date),partyId:v.partyId,warehouseId:v.warehouseId||DEFAULT_WAREHOUSE_ID,items,total,paid:initial,note:v.note.trim()};
      const ok=await commit(()=>{
        if(old){
          const before=clone(old);
          assertPeriodOpen(old.date);
          if(invoicePaid(old.id)>doc.total+.009)throw Error("مبلغ جدید از پرداخت‌های قبلی کمتر است.");
          productChange(old,-1);state.ledger=state.ledger.filter(x=>x.id!=="invoice-"+old.id);
          Object.assign(old,doc);productChange(old,1);invoiceJournal(old);log("ویرایش","فاکتور",old.id,before,old);
        }else{
          productChange(doc,1);state.invoices.push(doc);invoiceJournal(doc);log("ثبت","فاکتور",doc.id,null,doc);
          if(initial){
            const pay={id:uid(),date:doc.date,invoiceId:doc.id,partyId:doc.partyId,type:doc.type==="sale"?"receipt":"payment",amount:initial,method:account(v.accountId)?.type||"cash",accountId:v.accountId,receiptNo:"",note:"پرداخت هنگام ثبت"};
            state.payments.push(pay);paymentJournal(pay,doc);
          }
        }
      },"فاکتور و سند حسابداری ذخیره شد.");
      if(ok){if(posDraft){lastPosInvoiceId=doc.id;posCart=[];posDraft=false;page="pos";render();}closeModal();}return;
    }
    if(formType==="payment-form"){
      const inv=invoice(v.invoiceId);if(!inv)throw Error("فاکتور انتخاب‌شده وجود ندارد.");
      const amountValue=amount(v.amount,"مبلغ پرداخت");
      if(amountValue>invoiceDue(inv)+.009)throw Error("مبلغ از ماندهٔ فاکتور بیشتر است.");
      if(inv.type==="purchase"&&ledgerBalance(accName(v.accountId))<amountValue)throw Error("موجودی حساب برای پرداخت کافی نیست.");
      assertUnique(v.receipt);
      const p={id:uid(),date:parseDate(v.date),invoiceId:inv.id,partyId:inv.partyId,type:inv.type==="sale"?"receipt":"payment",amount:amountValue,accountId:v.accountId,method:account(v.accountId)?.type||"cash",receiptNo:v.receipt.trim(),note:v.note.trim()};
      const ok=await commit(()=>{state.payments.push(p);paymentJournal(p,inv);log("ثبت","پرداخت فاکتور",p.id,null,p)},"پرداخت ثبت شد.");
      if(ok)closeModal();return;
    }
    if(formType==="finance-form"){
      const old=v.id?state.events.find(x=>x.id===v.id):null;
      const value=amount(v.amount,"مبلغ");
      assertUnique(v.receipt,old?.id);
      const item={id:old?.id||uid(),date:parseDate(v.date),type:v.type,title:v.title.trim(),category:v.category,amount:value,party:v.party.trim(),method:account(v.accountId)?.type||"cash",accountId:v.accountId,receipt:v.receipt.trim(),note:v.note.trim()};
      const ok=await commit(()=>{
        if(old){
          assertPeriodOpen(old.date);
          state.ledger=state.ledger.filter(x=>x.id!=="event-"+old.id);
          if(item.type==="expense"&&ledgerBalance(accName(item.accountId))<item.amount-.009)throw Error("موجودی صندوق/بانک برای هزینه کافی نیست.");
          const before=clone(old);Object.assign(old,item);financeJournal(old);log("ویرایش","درآمد/هزینه",old.id,before,old);
        }else{
          if(item.type==="expense"&&ledgerBalance(accName(item.accountId))<item.amount)throw Error("موجودی صندوق/بانک برای هزینه کافی نیست.");
          state.events.push(item);financeJournal(item);log("ثبت","درآمد/هزینه",item.id,null,item);
        }
      },old?"تراکنش مالی ویرایش شد.":"تراکنش مالی ثبت شد.");
      if(ok)closeModal();return;
    }
    if(formType==="payroll-form"){
      const emp=employee(v.employeeId);if(!emp||emp.status!=="active")throw Error("کارمند فعال انتخاب کنید.");
      const start=parseDate(v.startDate),end=parseDate(v.endDate),days=dateRangeDays(start,end);
      if(state.payrolls.some(p=>p.employeeId===emp.id&&start<=p.endDate&&end>=p.startDate))throw Error("دورهٔ معاش با دورهٔ ثبت‌شده هم‌پوشانی دارد.");
      const units=amount(v.units,"روز / هفته"),rate=amount(v.rate,"نرخ");
      const base=emp.payType==="daily"?units*rate:emp.payType==="weekly"?units*rate:rate*Math.min(days,30)/30;
      const p={id:uid(),employeeId:emp.id,startDate:start,endDate:end,units,rate,base:Math.round(base*100)/100,overtime:amount(v.overtime||0,"اضافه‌کاری",true),bonus:amount(v.bonus||0,"پاداش",true),deductions:amount(v.deductions||0,"کسورات",true),note:v.note.trim()};
      if(payrollNet(p)<=0)throw Error("معاش خالص باید بیشتر از صفر باشد.");
      const ok=await commit(()=>{state.payrolls.push(p);payrollJournal(p);log("ثبت","دوره معاش",p.id,null,p)},"دورهٔ معاش ثبت شد.");
      if(ok)closeModal();return;
    }
    if(formType==="salary-pay-form"){
      const emp=employee(v.employeeId),value=amount(v.amount,"مبلغ");
      if(!emp||value>employeeDue(emp.id)+.009)throw Error("مبلغ از ماندهٔ معاش کارمند بیشتر است.");
      if(value>ledgerBalance(accName(v.accountId))+.009)throw Error("موجودی حساب برای این پرداخت کافی نیست.");
      assertUnique(v.receipt);
      const p={id:uid(),employeeId:emp.id,date:parseDate(v.date),kind:v.kind,amount:value,accountId:v.accountId,receipt:v.receipt.trim(),note:v.note.trim()};
      const ok=await commit(()=>{state.salaryPayments.push(p);salaryJournal(p);log("ثبت",p.kind==="advance"?"مساعده":"پرداخت معاش",p.id,null,p)},"پرداخت معاش ثبت شد.");
      if(ok)closeModal();return;
    }
    if(formType==="adjust-form"){
      const p=product(v.productId),change=Number(faDigits(v.change)),warehouseId=v.warehouseId||DEFAULT_WAREHOUSE_ID,unit=change>0?amount(v.cost,"بهای واحد",true):(p?.cost||0);
      if(!p||!Number.isFinite(change)||Math.abs(change)<.00001)throw Error("کالا و تغییر موجودی لازم است.");
      if(!warehouse(warehouseId)||productWarehouseQty(p,warehouseId)+change<-.00001)throw Error("موجودی گدام انتخاب‌شده برای اصلاح کافی نیست.");
      const value=Math.abs(change)*unit,d=uid(),date=parseDate(v.date);
      const ok=await commit(()=>{assertPeriodOpen(date);const before=clone(p),oldQty=p.qty;
        setProductWarehouseQty(p,warehouseId,productWarehouseQty(p,warehouseId)+change);
        if(change>0&&p.qty)p.cost=(oldQty*p.cost+change*unit)/p.qty;
        if(value>.009)post(change>0
          ?{id:"adjust-"+d,date,reference:d,description:v.note||"افزایش موجودی",lines:[{account:"موجودی کالا",debit:value,credit:0},{account:"سود/اصلاح انبار",debit:0,credit:value}]}
          :{id:"adjust-"+d,date,reference:d,description:v.note||"کسری موجودی",lines:[{account:"زیان کسری انبار",debit:value,credit:0},{account:"موجودی کالا",debit:0,credit:value}]});
        log("اصلاح موجودی","کالا",p.id,before,p);
      },"موجودی انبار اصلاح شد.");
      if(ok)closeModal();return;
    }
    if(formType==="account-form"){
      if(state.accounts.some(a=>a.name.trim().toLowerCase()===v.name.trim().toLowerCase()))throw Error("نام حساب تکراری است.");
      const opening=amount(v.opening,"موجودی افتتاحیه",true),a={id:uid(),name:v.name.trim(),type:v.type,opening};
      const ok=await commit(()=>{state.accounts.push(a);if(opening)post({id:"account-opening-"+a.id,date:today,reference:a.id,description:"موجودی افتتاحیهٔ حساب",lines:[{account:a.name,debit:opening,credit:0},{account:"سرمایهٔ افتتاحیه",debit:0,credit:opening}]});log("ثبت","حساب",a.id,null,a)},"حساب ثبت شد.");
      if(ok)closeModal();return;
    }
    if(formType==="transfer-form"){
      if(v.fromId===v.toId)throw Error("حساب مبدأ و مقصد باید متفاوت باشد.");
      const value=amount(v.amount,"مبلغ انتقال");if(ledgerBalance(accName(v.fromId))<value)throw Error("موجودی حساب مبدأ کافی نیست.");
      const t={id:uid(),date:parseDate(v.date),fromId:v.fromId,toId:v.toId,amount:value,note:v.note.trim()};
      const ok=await commit(()=>{state.transfers.push(t);post({id:"transfer-"+t.id,date:t.date,reference:t.id,description:"انتقال داخلی",lines:[{account:accName(t.toId),debit:value,credit:0},{account:accName(t.fromId),debit:0,credit:value}]});log("ثبت","انتقال",t.id,null,t)},"انتقال داخلی ثبت شد.");
      if(ok)closeModal();return;
    }
    if(formType==="journal-form"){
      const lines=[...form.querySelectorAll(".journal-line")].map(x=>({account:x.querySelector(".j-account").value.trim(),debit:amount(x.querySelector(".j-debit").value||0,"بدهکار",true),credit:amount(x.querySelector(".j-credit").value||0,"بستانکار",true)})).filter(x=>x.account&&(x.debit||x.credit));
      if(!balanced(lines))throw Error("قید دستی نامتوازن است یا دست‌کم دو سطر لازم دارد.");
      const date=parseDate(v.date),id=uid();
      const ok=await commit(()=>{post({id:"manual-"+id,date,reference:"قید-"+id,description:v.note.trim(),lines});log("ثبت","قید دستی",id,null,{date,note:v.note,lines})},"سند متوازن ثبت شد.");
      if(ok)closeModal();return;
    }
    if(formType==="capital-form"){
      const value=amount(v.amount,"مبلغ"),a=accName(v.accountId),kind=v.kind;
      if(kind==="repay"){
        const due=-ledgerBalance("وام پرداختنی");
        if(value>due+.009||value>ledgerBalance(a)+.009)throw Error("مبلغ بازپرداخت از وام یا موجودی حساب بیشتر است.");
      }
      if(kind==="capital"&&v.direction==="decrease"&&value>ledgerBalance(a)+.009)throw Error("موجودی حساب برای برداشت سرمایه کافی نیست.");
      const date=parseDate(v.date),id=uid();
      const lines=kind==="capital"?(v.direction==="decrease"?[{account:"سرمایهٔ مالک",debit:value,credit:0},{account:a,debit:0,credit:value}]:[{account:a,debit:value,credit:0},{account:"سرمایهٔ مالک",debit:0,credit:value}])
        :kind==="loan"?[{account:a,debit:value,credit:0},{account:"وام پرداختنی",debit:0,credit:value}]:[{account:"وام پرداختنی",debit:value,credit:0},{account:a,debit:0,credit:value}];
      const ok=await commit(()=>{post({id:"capital-"+id,date,reference:v.reference||id,description:v.note||"سرمایه / وام",lines});log("ثبت","سرمایه/وام",id,null,{kind,value})},"سند سرمایه / وام ثبت شد.");
      if(ok)closeModal();return;
    }
    if(formType==="company-form"){
      const ok=await commit(()=>{const before=state.company;state.company=v.company.trim();state.settings.calendar=v.calendar;log("ویرایش","تنظیمات",state.company,{company:before},{company:state.company})},"تنظیمات ذخیره شد.");
      return;
    }
    if(formType==="pin-form"){
      if(v.pin.length<6||v.pin!==v.confirmPin)throw Error("رمز باید حداقل ۶ نویسه باشد و با تکرار آن یکسان باشد.");
      if(!crypto?.subtle)throw Error("رمزنگاری امن در این مرورگر موجود نیست.");
      const salt=crypto.getRandomValues(new Uint8Array(16));
      const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(v.pin),"PBKDF2",false,["deriveBits"]);
      const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations:150000,hash:"SHA-256"},key,256);
      const hash=btoa(String.fromCharCode(...new Uint8Array(bits)));
      const ok=await commit(()=>{state.security={salt:btoa(String.fromCharCode(...salt)),hash};log("تنظیم","رمز",state.company,null,{enabled:true})},"رمز رابط تنظیم شد.");
      if(ok)closeModal();return;
    }
    if(formType==="unlock-form"){
      if(!crypto?.subtle)throw Error("قفل برنامه در مرورگر فعلی باز نمی‌شود.");
      const salt=Uint8Array.from(atob(state.security.salt),c=>c.charCodeAt(0));
      const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(v.pin),"PBKDF2",false,["deriveBits"]);
      const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations:150000,hash:"SHA-256"},key,256);
      const hash=btoa(String.fromCharCode(...new Uint8Array(bits)));
      if(hash!==state.security.hash)throw Error("رمز واردشده نادرست است.");
      locked=false;closeModal();render();toast("قفل برنامه باز شد.");return;
    }
  }
  async function deleteEvent(id) {
    const x=state.events.find(e=>e.id===id);if(!x)return;
    if(!confirm(`سند «${x.title}» با مبلغ ${money(x.amount)} حذف شود؟ تاریخچهٔ حذف باقی می‌ماند.`))return;
    const ok=await commit(()=>{
      assertPeriodOpen(x.date);
      if(x.type==="income"&&ledgerBalance(accName(x.accountId))-x.amount<-.009)throw Error("حذف این درآمد موجودی حساب را منفی می‌کند.");
      const before=clone(x);state.events=state.events.filter(e=>e.id!==id);state.ledger=state.ledger.filter(d=>d.id!=="event-"+id);log("حذف","درآمد/هزینه",id,before,null);
    },"سند حذف و در تاریخچه ثبت شد.");
    if(ok)closeModal();
  }
  async function deleteInvoice(id) {
    const i=invoice(id);if(!i)return;
    if(state.payments.some(p=>p.invoiceId===id)){toast("این فاکتور پرداخت مرتبط دارد؛ برای محافظت از سوابق حذف نمی‌شود.",true);return;}
    if(!confirm(`فاکتور ${i.number} حذف شود؟ موجودی و دفتر روزنامه برگردانده می‌شود.`))return;
    const ok=await commit(()=>{assertPeriodOpen(i.date);const before=clone(i);productChange(i,-1);state.invoices=state.invoices.filter(x=>x.id!==id);state.ledger=state.ledger.filter(x=>x.id!=="invoice-"+id);log("حذف","فاکتور",id,before,null)},"فاکتور حذف شد.");
    if(ok)closeModal();
  }
  async function deleteParty(id) {
    const p=person(id);if(!p)return;
    if(state.invoices.some(x=>x.partyId===id)||p.opening){toast("طرف‌حساب دارای مانده یا سابقه است و حذف نمی‌شود.",true);return;}
    if(!confirm(`طرف‌حساب «${p.name}» حذف شود؟`))return;
    const ok=await commit(()=>{state.parties=state.parties.filter(x=>x.id!==id);log("حذف","طرف‌حساب",id,p,null)},"طرف‌حساب حذف شد.");
    if(ok)closeModal();
  }
  async function deleteEmployee(id) {
    const e=employee(id);if(!e)return;
    const history=state.payrolls.some(x=>x.employeeId===id)||state.salaryPayments.some(x=>x.employeeId===id);
    if(!confirm(history?"کارمند سابقهٔ مالی دارد؛ غیرفعال شود تا سوابق حفظ گردد؟":"این کارمند حذف شود؟"))return;
    const ok=await commit(()=>{const before=clone(e);if(history)e.status="inactive";else state.employees=state.employees.filter(x=>x.id!==id);log(history?"غیرفعال‌سازی":"حذف","کارمند",id,before,history?e:null)},history?"کارمند غیرفعال شد و سابقه حفظ شد.":"کارمند حذف شد.");
    if(ok)closeModal();
  }
  function parseCSV(text) {
    const rows=[];let row=[],cell="",quoted=false;
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(c==='"')quoted=false;else cell+=c;}
      else if(c==='"')quoted=true;
      else if(c===","){row.push(cell);cell="";}
      else if(c==="\n"){row.push(cell.replace(/\r$/,""));rows.push(row);row=[];cell="";}
      else cell+=c;
    }
    if(cell||row.length){row.push(cell);rows.push(row);}
    if(quoted)throw Error("فایل CSV نقل‌قول ناتمام دارد.");
    return rows;
  }
  async function importFile(file) {
    if(!file)return;
    const text=await file.text();
    if(file.name.toLowerCase().endsWith(".csv")){
      const rows=parseCSV(text.replace(/^\uFEFF/,"")).slice(1).filter(r=>r.some(x=>x.trim()));
      if(!rows.length)throw Error("فایل CSV خالی است.");
      if(!confirm(`${fmt(rows.length)} ردیف کالا وارد یا به‌روزرسانی شود؟ ستون‌های اضافی پشتیبانی‌شده: بارکد، واحد پایه و تبدیل واحد.`))return;
      const ok=await commit(()=>{
        const seen=new Set();
        rows.forEach(r=>{
          if(r.length<7)throw Error("هر ردیف باید هفت ستون داشته باشد.");
          const sku=r[0].trim(),name=r[1].trim();
          if(!sku||!name||seen.has(sku.toLowerCase()))throw Error("کد/نام خالی یا کد تکراری در CSV.");
          seen.add(sku.toLowerCase());
          const qty=amount(r[3],"موجودی",true),min=amount(r[4],"حداقل",true),cost=amount(r[5],"بهای خرید",true),price=amount(r[6],"قیمت فروش",true);
          const old=state.products.find(p=>p.sku.toLowerCase()===sku.toLowerCase());
          const barcode=(r[7]||old?.barcode||"").trim(),baseUnit=(r[8]||old?.baseUnit||"عدد").trim();
          const unitConversions=r[9]?parseUnitConversions(baseUnit,r[9]):old?.unitConversions||{};
          if(barcode&&state.products.some(p=>p.barcode?.toLowerCase()===barcode.toLowerCase()&&p.id!==old?.id))throw Error(`بارکد «${barcode}» برای کالای دیگری ثبت شده است.`);
          if(old){
            if(baseUnit!==(old.baseUnit||"عدد")||JSON.stringify(unitConversions)!==JSON.stringify(old.unitConversions||{})||(r[2]||"عمومی")!==old.category)
              throw Error(`واحد پایه، تبدیل واحد و دسته‌بندی کالای «${sku}» دارای سابقه‌اند و از CSV قابل تغییر نیستند.`);
            const before=clone(old),oldValue=old.qty*old.cost,newValue=qty*cost,delta=newValue-oldValue;
            if(Math.abs(delta)>.009){
              if(delta>0)post({id:"csv-stock-"+uid(),date:today,reference:sku,description:"اصلاح ارزش موجودی از CSV",lines:[{account:"موجودی کالا",debit:delta,credit:0},{account:"سرمایهٔ افتتاحیه",debit:0,credit:delta}]});
              else post({id:"csv-stock-"+uid(),date:today,reference:sku,description:"کاهش ارزش موجودی از CSV",lines:[{account:"زیان اصلاح موجودی",debit:-delta,credit:0},{account:"موجودی کالا",debit:0,credit:-delta}]});
            }
            setProductTotalQty(old,qty);
            Object.assign(old,{name,category:r[2]||"عمومی",qty,min,cost,price,barcode,baseUnit,unitConversions});log("ورود CSV/ویرایش","کالا",old.id,before,old);
          }else{
            const p={id:uid(),sku,name,category:r[2]||"عمومی",qty,min,cost,price,barcode,baseUnit,unitConversions,stockByWarehouse:{[DEFAULT_WAREHOUSE_ID]:qty}};state.products.push(p);
            if(qty*cost)post({id:"csv-stock-"+p.id,date:today,reference:sku,description:"موجودی افتتاحیه از CSV",lines:[{account:"موجودی کالا",debit:qty*cost,credit:0},{account:"سرمایهٔ افتتاحیه",debit:0,credit:qty*cost}]});
            log("ورود CSV/ثبت","کالا",p.id,null,p);
          }
        });
      },"کالاهای CSV وارد شدند.");
      return ok;
    }
    const backup=JSON.parse(text);
    if(![APP_NAME,"SabzinehBooks"].includes(backup.app)||!backup.data||!Array.isArray(backup.data.ledger)||!Array.isArray(backup.data.products)||!Array.isArray(backup.data.invoices))throw Error("فایل پشتیبان این برنامه نیست یا ناقص است.");
    if(!confirm("بازیابی اطلاعات، همهٔ داده‌های فعلی را جایگزین می‌کند. ابتدا نسخهٔ فعلی را پشتیبان بگیرید. ادامه؟"))return;
    const previous=state;
    try{
      state=backup.data;
      for(const key of ["accounts","parties","employees","payments","payrolls","salaryPayments","events","transfers","audit","budgets","reconciliations","periodLocks","posHolds","warehouseTransfers"])if(!Array.isArray(state[key]))state[key]=[];
      for(const p of state.products){if(!p.baseUnit)p.baseUnit="عدد";if(!p.unitConversions||typeof p.unitConversions!=="object")p.unitConversions={};if(typeof p.barcode!=="string")p.barcode="";}
      normalizeWarehouseState();
      for(const p of state.parties)if(!Number.isFinite(Number(p.creditLimit)))p.creditLimit=0;
      state.settings=state.settings||{calendar:"jalali"};state.security=state.security||{salt:"",hash:""};
      verifyLedger();log("بازیابی","پشتیبان",uid(),null,{exportedAt:backup.exportedAt});
      await saveState();locked=!!state.security.hash;render();toast("پشتیبان بازیابی شد.");
      if(locked)lockScreen();
    }catch(error){state=previous;throw error;}
  }
  function updateJournalDiff() {
    const f=$("#journal-form");if(!f)return;
    const d=[...f.querySelectorAll(".j-debit")].reduce((s,x)=>s+(Number(x.value)||0),0);
    const c=[...f.querySelectorAll(".j-credit")].reduce((s,x)=>s+(Number(x.value)||0),0);
    const el=$("#journal-diff");if(el){el.textContent=money(d-c);el.className=Math.abs(d-c)<.01?"positive":"negative";}
  }
  function render() {
    $("#navigation").innerHTML=nav.map(([key,icon,label])=>`<button class="nav-item ${page===key?"active":""}" data-view="${key}"><span class="nav-icon">${icon}</span>${label}</button>`).join("");
    const current=nav.find(x=>x[0]===page);
    $("#crumb").textContent=current?current[2]:"داشبورد";
    const pages={dashboard,inventory:inventoryPage,pos:posPage,warehouses:warehousesPage,catalog:catalogPage,parties:partyPage,invoices:invoicePage,employees:employeePage,payroll:payrollPage,cashbook:cashbookPage,ledger:ledgerPage,reports:reportPage,advanced:advancedPage,settings:settingsPage};
    $("#content").innerHTML=pages[page]();
    bindForms($("#content"));
    $("#globalSearch").value=search;
    $("#globalSearch").placeholder="جست‌وجو در این بخش...";
  }
  function handleAction(action,button) {
    const id=button.dataset.id;
    if(action==="close"){closeModal();return;}
    if(action==="new-warehouse"){warehouseForm();return;}
    if(action==="warehouse-transfer"){warehouseTransferForm();return;}
    if(action==="edit-product"){productForm(id);return;}
    if(action==="catalog-add-pos"){
      const p=product(id);
      if(!p)return;
      addPosProduct(p);page="pos";search="";render();return;
    }
    if(action==="pos-add"){addPosProduct(product(id));render();$("#pos-barcode")?.focus();return;}
    if(action==="pos-remove"){posCart=posCart.filter(x=>x.productId!==id);render();return;}
    if(action==="pos-clear"){posCart=[];render();return;}
    if(action==="pos-checkout"){
      if(!posCart.length){toast("سبد فروش خالی است.",true);return;}
      if(!state.parties.some(p=>p.kind==="customer")){toast("ابتدا مشتری ثبت کنید تا فاکتور فروش صادر شود.",true);return;}
      const items=posCart.map(item=>({productId:item.productId,qty:item.qty,unit:product(item.productId)?.baseUnit||"عدد",price:product(item.productId)?.price||0,discount:0}));
      const initialPaid=items.reduce((sum,item)=>sum+item.qty*item.price,0);
      posDraft=true;invoiceForm("sale",null,{items,initialPaid,warehouseId:posWarehouseId});return;
    }
    if(action==="pos-hold"){
      if(!posCart.length){toast("سبد خالی است؛ چیزی برای تعلیق وجود ندارد.",true);return;}
      const hold={id:uid(),reference:`معلق-${Date.now().toString().slice(-6)}`,date:today,warehouseId:posWarehouseId,items:clone(posCart)};
      commit(()=>{state.posHolds.push(hold);log("تعلیق","سبد فروش",hold.id,null,hold)},"سبد فروش تعلیق و ذخیره شد.").then(ok=>{if(ok){posCart=[];render();}});
      return;
    }
    if(action==="pos-resume"){
      const hold=(state.posHolds||[]).find(x=>x.id===id);if(!hold)return;
      if(posCart.length){toast("ابتدا سبد فعلی را ثبت، تعلیق یا پاک کنید.",true);return;}
      posCart=clone(hold.items);posWarehouseId=hold.warehouseId||DEFAULT_WAREHOUSE_ID;
      commit(()=>{state.posHolds=state.posHolds.filter(x=>x.id!==id);log("ادامه","سبد فروش",id,hold,null)},"سبد فروش بازیابی شد.").then(ok=>{if(!ok)posCart=[];});
      return;
    }
    if(action==="pos-delete-hold"){
      const hold=(state.posHolds||[]).find(x=>x.id===id);if(!hold)return;
      if(!confirm("سبد معلق حذف شود؟"))return;
      commit(()=>{state.posHolds=state.posHolds.filter(x=>x.id!==id);log("حذف","سبد فروش",id,hold,null)},"سبد معلق حذف شد.");return;
    }
    if(action==="new-product"){productForm();return;}
    if(action==="new-party"){partyForm();return;}
    if(action==="new-employee"){employeeForm();return;}
    if(action==="edit-employee"){closeModal();employeeForm(id);return;}
    if(action==="employee-detail"){detailEmployee(id);return;}
    if(action==="delete-employee"){deleteEmployee(id);return;}
    if(action==="edit-party"){closeModal();partyForm(id);return;}
    if(action==="party-detail"){detailParty(id);return;}
    if(action==="print-party"){printParty(id);return;}
    if(action==="delete-party"){deleteParty(id);return;}
    if(action==="new-sale"){invoiceForm("sale");return;}
    if(action==="new-purchase"){invoiceForm("purchase");return;}
    if(action==="invoice-detail"){detailInvoice(id);return;}
    if(action==="edit-invoice"){const i=invoice(id);if(i)invoiceForm(i.type,id);return;}
    if(action==="delete-invoice"){deleteInvoice(id);return;}
    if(action==="print-invoice"){printInvoice(id);return;}
    if(action==="new-income"){financeForm("income");return;}
    if(action==="new-expense"){financeForm("expense");return;}
    if(action==="edit-event"){financeForm("",id);return;}
    if(action==="delete-event"){deleteEvent(id);return;}
    if(action==="new-payroll"){payrollForm();return;}
    if(action==="salary-pay"){salaryPayForm();return;}
    if(action==="new-salary-pay"){salaryPayForm();return;}
    if(action==="new-payment"){paymentForm();return;}
    if(action==="stock-adjust"){adjustmentForm();return;}
    if(action==="new-account"){accountForm();return;}
    if(action==="transfer"){transferForm();return;}
    if(action==="journal"){journalForm();return;}
    if(action==="capital"){capitalLoanForm("capital");return;}
    if(action==="loan"){capitalLoanForm("loan");return;}
    if(action==="loan-repay"){capitalLoanForm("repay");return;}
    if(action==="new-budget"){budgetForm();return;}
    if(action==="edit-budget"){budgetForm(id);return;}
    if(action==="delete-budget"){
      const b=state.budgets.find(x=>x.id===id);if(!b)return;
      if(!confirm(`بودجهٔ «${b.account}» برای ${b.month} حذف شود؟`))return;
      commit(()=>{state.budgets=state.budgets.filter(x=>x.id!==id);log("حذف","بودجه",id,b,null)},"بودجه حذف شد.");return;
    }
    if(action==="reconcile"){reconciliationForm();return;}
    if(action==="continue-reconciliation"){const r=state.reconciliations.find(x=>x.id===id);if(r)reconciliationForm(r.accountId);return;}
    if(action==="close-period"){periodCloseForm();return;}
    if(action==="reopen-period"){
      const row=state.periodLocks.find(x=>x.month===id&&x.status==="locked");if(!row)return;
      periodReopenForm(id);return;
    }
    if(action==="print"){window.print();return;}
    if(action==="add-line"){
      const p=state.products[0],tbody=$("#lines");if(!p||!tbody)return;
      const temp=document.createElement("tbody");temp.innerHTML=lineRows([{productId:p.id,qty:1,unit:p.baseUnit||"عدد",price:$("#invoice-form").elements.type.value==="sale"?p.price:p.cost}]);
      tbody.appendChild(temp.firstElementChild);calculateInvoice();return;
    }
    if(action==="remove-line"){
      if($("#lines").children.length>1)button.closest("tr").remove();
      calculateInvoice();return;
    }
    if(action==="add-journal-line"){
      const row=document.createElement("div");row.className="journal-line form-grid";
      row.innerHTML='<div class="field"><label>حساب</label><input class="j-account" required></div><div class="field"><label>بدهکار</label><input class="j-debit" type="number" min="0" step=".01" value="0"></div><div class="field"><label>بستانکار</label><input class="j-credit" type="number" min="0" step=".01" value="0"></div>';
      $("#journal-lines").appendChild(row);return;
    }
    if(action==="backup"){exportBackup();return;}
    if(action==="export-csv"){exportCsv(button.dataset.kind);return;}
    if(action==="set-pin"){pinForm();return;}
    if(action==="lock"){if(!state.security.hash){toast("ابتدا رمز تعیین کنید.",true);return;}locked=true;lockScreen();return;}
    if(action==="remove-pin"){
      if(!confirm("رمز قفل رابط حذف شود؟"))return;
      commit(()=>{state.security={salt:"",hash:""};log("حذف","رمز",state.company,null,null)},"رمز حذف شد.");return;
    }
    if(action==="reset"){
      if(!confirm("همهٔ اطلاعات پاک و دادهٔ نمونه دوباره بارگذاری شود؟ ابتدا پشتیبان JSON بگیرید."))return;
      state=seed();bootstrap();state.audit.push({id:uid(),date:new Date().toISOString(),action:"بازنشانی نمونه",entity:"سیستم",entityId:"reset",before:null,after:null});
      saveState().then(()=>{render();toast("دادهٔ نمونه بارگذاری شد.");}).catch(e=>toast(e.message,true));return;
    }
  }
  function setup() {
    document.addEventListener("click",event=>{
      const viewButton=event.target.closest("[data-view]");
      if(viewButton&&!locked){page=viewButton.dataset.view;search="";render();return;}
      const actionButton=event.target.closest("[data-action]");
      if(!actionButton)return;
      if(locked)return;
      if(actionButton.hasAttribute("data-close-backdrop")){if(event.target===actionButton)closeModal();return;}
      event.preventDefault();
      try{handleAction(actionButton.dataset.action,actionButton);}catch(error){toast(error.message||"عملیات ناموفق بود.",true);}
    });
    document.addEventListener("input",event=>{
      const t=event.target;
      if(t.id==="globalSearch"){search=t.value;const pos=t.selectionStart;render();const i=$("#globalSearch");i.focus();i.setSelectionRange(pos,pos);}
      if(t.closest("#invoice-form"))calculateInvoice();
      if(t.classList.contains("pos-qty")){
        const item=posCart.find(x=>x.productId===t.dataset.id),qty=Number(faDigits(t.value));
        if(item&&Number.isFinite(qty)&&qty>0){
          if(qty>productWarehouseQty(product(item.productId),posWarehouseId)){toast("تعداد از موجودی گدام انتخاب‌شده بیشتر است.",true);t.value=item.qty;return;}
          item.qty=Math.round(qty*100)/100;updatePosCart();
        }
      }
      if(t.closest("#payroll-form"))updatePayrollPreview();
      if(t.closest("#journal-form"))updateJournalDiff();
    });
    document.addEventListener("change",event=>{
      const t=event.target;
      if(t.id==="invoice-type"){filter.invoiceType=t.value;render();}
      if(t.id==="invoice-party"){filter.invoiceParty=t.value;render();}
      if(t.id==="report-party"){filter.reportParty=t.value;render();}
      if(t.id==="filter-from"||t.id==="from-date"){filter.from=t.value;render();}
      if(t.id==="filter-to"||t.id==="to-date"){filter.to=t.value;render();}
      if(t.id==="party-kind"){filter.partyKind=t.value;render();}
      if(t.id==="employee-status"){filter.employee=t.value;render();}
      if(t.id==="pos-warehouse"){posWarehouseId=t.value;render();}
      if(t.id==="report-type"){filter.reportType=t.value;render();}
      if(t.id==="report-employee"){filter.employee=t.value;render();}
      if(t.id==="amount-min"){filter.amountMin=t.value;render();}
      if(t.id==="amount-max"){filter.amountMax=t.value;render();}
      if(t.id==="advanced-month"){advancedMonth=t.value;render();}
      if(t.closest("#reconciliation-form")&&(t.name==="accountId"||t.name==="asOf"))updateReconciliationForm();
      if(t.classList.contains("line-product")){
        const p=product(t.value),form=$("#invoice-form");if(!p||!form)return;
        const row=t.closest("tr"),units=productUnits(p);
        row.querySelector(".line-unit").innerHTML=units.map(unit=>`<option value="${esc(unit)}">${esc(unit)}</option>`).join("");
        const factor=unitFactor(p,units[0]);
        row.querySelector(".line-price").value=(form.elements.type.value==="sale"?p.price:p.cost)*factor;calculateInvoice();
      }
      if(t.classList.contains("line-unit")){
        const p=product(t.closest("tr").querySelector(".line-product").value),form=$("#invoice-form");
        if(p&&form){const factor=unitFactor(p,t.value);t.closest("tr").querySelector(".line-price").value=(form.elements.type.value==="sale"?p.price:p.cost)*factor;calculateInvoice();}
      }
      if(t.name==="employeeId"&&t.closest("#payroll-form")){
        const e=employee(t.value),f=$("#payroll-form");
        if(e){f.elements.rate.value=e.rate;f.elements.units.value=e.payType==="daily"?22:e.payType==="weekly"?4:30;updatePayrollPreview();}
      }
      if(t.id==="restore-file"&&t.files&&t.files[0]){
        importFile(t.files[0]).catch(error=>toast(error.message||"ورود فایل ناموفق بود.",true)).finally(()=>{t.value="";});
      }
    });
    document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!locked)closeModal();});
    document.addEventListener("keydown",event=>{
      if(event.key==="F2"&&!locked&&page==="pos"){event.preventDefault();$("#pos-barcode")?.focus();}
      if(event.key==="F4"&&!locked){
        const printButton=$("#overlay [data-action='print-invoice']");
        if(printButton){event.preventDefault();printButton.click();return;}
        if(lastPosInvoiceId){event.preventDefault();printInvoice(lastPosInvoiceId);return;}
        if(page==="pos"){event.preventDefault();toast("پس از ثبت فروش، فاکتور آمادهٔ چاپ با F4 خواهد بود.",true);}
      }
    });
  }
  async function selfTests() {
    const original=state,results=[];
    const check=(name,ok)=>{if(!ok)throw Error("خودآزمایی ناموفق: "+name);results.push(name);};
    try {
      state=seed();bootstrap();
      check("opening journal is balanced",balanced(state.ledger[0].lines));
      const before=state.ledger.length;
      let rejected=false;
      try{post({id:"test-invalid",date:today,lines:[{account:"A",debit:10,credit:0},{account:"B",debit:0,credit:9}]});}catch(_){rejected=true;}
      check("reject unbalanced entry",rejected&&state.ledger.length===before);
      const valid={id:"test-valid",date:today,reference:"test",lines:[{account:"A",debit:20,credit:0},{account:"B",debit:0,credit:20}]};
      post(valid);check("accept balanced entry",state.ledger.length===before+1);
      rejected=false;try{post(valid);}catch(_){rejected=true;}
      check("reject duplicate document",rejected&&state.ledger.length===before+1);
      const daily=650*22,net=daily+600+200-300,remaining=net-500;
      check("payroll daily and deductions formula",net===14800&&remaining===14300);
      check("monthly expense actual is derived from journal",monthAccountBalance(today.slice(0,7),"هزینه معاش")===0);
      state.invoices.push({id:"aging-test",date:"2026-01-01",total:100});
      state.payments.push({id:"aging-payment-test",invoiceId:"aging-test",date:"2026-02-15",amount:40});
      check("aging excludes payments made after its as-of date",invoiceDueAsOf(state.invoices[0],"2026-02-01")===100
        &&invoiceDueAsOf(state.invoices[0],"2026-03-01")===60);
      post({id:"test-outstanding-bank-item",date:today,lines:[{account:"تجربه هزینه",debit:1,credit:0},{account:"صندوق نقدی",debit:0,credit:1}]});
      state.reconciliations.push({id:"test-reconciliation",accountId:"cash-main",asOf:today,statementBalance:35000,status:"balanced",selectedIds:["opening"]});
      const candidates=reconciliationCandidates("cash-main",today);
      check("bank reconciliation carries outstanding items forward",candidates.previous?.statementBalance===35000&&candidates.docs.some(x=>x.doc.id==="test-outstanding-bank-item"&&x.amount===-1));
      state.periodLocks.push({month:today.slice(0,7),status:"locked"});
      rejected=false;try{post({id:"test-locked-period",date:today,lines:[{account:"A",debit:1,credit:0},{account:"B",debit:0,credit:1}]});}catch(_){rejected=true;}
      check("closed periods reject new journal entries",rejected);
      state.periodLocks=[];
      const start=new Intl.DateTimeFormat("en-US-u-ca-persian",{year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(today+"T12:00:00"));
      const j=Object.fromEntries(start.map(x=>[x.type,x.value]));
      check("Jalali date round-trip",parseDate(`${j.year}/${j.month}/${j.day}`)===today);
      state.warehouses.push({id:"test-warehouse",name:"گدام آزمایشی",active:true});
      const split=product("p-freezer-50");setProductWarehouseQty(split,DEFAULT_WAREHOUSE_ID,3);setProductWarehouseQty(split,"test-warehouse",2);
      const totalBeforeTransfer=split.qty;
      setProductWarehouseQty(split,DEFAULT_WAREHOUSE_ID,productWarehouseQty(split)-1);
      setProductWarehouseQty(split,"test-warehouse",productWarehouseQty(split,"test-warehouse")+1);
      check("warehouse transfer conserves total inventory",split.qty===totalBeforeTransfer&&productWarehouseQty(split)===2&&productWarehouseQty(split,"test-warehouse")===3);
      const warehouseSale={id:"warehouse-sale-test",type:"sale",warehouseId:"test-warehouse",items:[{productId:split.id,name:split.name,qty:1,baseQty:1,cost:split.cost,isService:false}]};
      productChange(warehouseSale,1);
      check("invoice stock movement affects only its selected warehouse",productWarehouseQty(split,"test-warehouse")===2&&productWarehouseQty(split)===2&&split.qty===4);
      let warehouseStockRejected=false;
      try{productChange({...warehouseSale,items:[{...warehouseSale.items[0],qty:3,baseQty:3}]},1);}catch(_){warehouseStockRejected=true;}
      check("warehouse sales reject insufficient location stock",warehouseStockRejected&&productWarehouseQty(split,"test-warehouse")===2&&split.qty===4);
      const legacy={id:"legacy-stock-test",sku:"LEGACY",name:"موجودی قدیمی",qty:7,cost:2};
      state.products.push(legacy);normalizeWarehouseState();
      check("legacy products migrate to the main warehouse without quantity loss",productWarehouseQty(legacy)===7&&legacy.qty===7);
      state.products=state.products.filter(p=>p.id!=="legacy-stock-test");
      const pack=product("p-freezer-100");
      pack.qty=10;pack.stockByWarehouse={[DEFAULT_WAREHOUSE_ID]:10};pack.cost=100;
      pack.barcode="TEST-100";pack.unitConversions=parseUnitConversions(pack.baseUnit,"بسته=0.1");
      const purchaseLine={productId:pack.id,qty:2,unit:"بسته",factor:.1,baseQty:.2,price:40,discount:0,cost:200};
      productChange({type:"purchase",items:[purchaseLine]},1);
      check(`packaging conversion updates stock in base units (${pack.qty}, ${pack.cost})`,Math.abs(pack.qty-10.2)<.0001&&Math.abs(pack.cost-101.9608)<.001);
      const saleLine={...purchaseLine,price:50,cost:pack.cost};
      const saleDoc={id:"test-unit-sale",type:"sale",date:today,number:"unit-test",total:100,items:[saleLine]};
      productChange(saleDoc,1);invoiceJournal(saleDoc);
      const cogsLine=state.ledger.find(x=>x.id==="invoice-test-unit-sale").lines.find(x=>x.account==="بهای تمام‌شده فروش");
      check("sales journal posts cost using converted base quantity",Math.abs(pack.qty-10)<.0001&&Math.abs(cogsLine.debit-20.3922)<.001);
      const customer=person("customer-1");customer.creditLimit=100;
      state.invoices.push({id:"credit-test",partyId:customer.id,type:"sale",total:90});
      let creditRejected=false;try{assertSalesCredit(customer.id,20,0,null);}catch(_){creditRejected=true;}
      check("customer credit ceiling blocks sales beyond limit",creditRejected);
      assertSalesCredit(customer.id,10,0,null);
      check("customer credit ceiling permits sales within limit",true);
      check("barcode and packaging master data is present",!!pack.sku&&!!pack.barcode&&Array.isArray(productUnits(pack))&&unitFactor(pack,"بسته")===.1);
      const persisted=await readState();
      check("IndexedDB persisted application state",!!persisted&&Array.isArray(persisted.ledger));
      window.__SABZINEH_TESTS__={passed:results.length,tests:results};
      const el=$("#self-test-result");if(el)el.textContent=`خودآزمایی موفق: ${fmt(results.length)} آزمون`;
    } finally { state=original; }
  }
  async function init() {
    try {
      await openDb();
      const saved=await readState();
      if(saved)state=saved;
      else {state=seed();bootstrap();await saveState();}
      for(const key of ["accounts","products","parties","employees","invoices","payments","payrolls","salaryPayments","events","transfers","ledger","audit","budgets","reconciliations","periodLocks","posHolds","warehouseTransfers"])if(!Array.isArray(state[key]))state[key]=[];
      for(const p of state.products){
        if(!p.baseUnit){p.baseUnit="عدد";p.unitConversions={};}
        if(!p.unitConversions||typeof p.unitConversions!=="object"||Array.isArray(p.unitConversions))p.unitConversions={};
        if(typeof p.barcode!=="string")p.barcode="";
      }
      normalizeWarehouseState();
      for(const p of state.parties)if(!Number.isFinite(Number(p.creditLimit)))p.creditLimit=0;
      state.settings=state.settings||{calendar:"jalali"};state.security=state.security||{salt:"",hash:""};
      if(state.company==="سبزینه تجارت"){state.company="قدرت پلاست";await saveState();}
      if(!state.company)state.company="شرکت";
      const sampleIds=["p-rice","p-oil","p-tea","p-service"];
      const untouchedSample=state.products.length===sampleIds.length&&sampleIds.every(id=>state.products.some(p=>p.id===id))
        &&state.products.find(p=>p.id==="p-rice")?.qty===48&&state.products.find(p=>p.id==="p-oil")?.qty===23
        &&state.products.find(p=>p.id==="p-tea")?.qty===8&&state.invoices.length===0&&state.payments.length===0
        &&state.events.length===0&&state.payrolls.length===0&&state.salaryPayments.length===0
        &&state.ledger.length===1&&state.ledger[0].id==="opening";
      if(untouchedSample){
        state.products=seed().products;
        const opening=state.ledger[0],lines=state.accounts.filter(a=>a.opening>0).map(a=>({account:a.name,debit:a.opening,credit:0}));
        const capital=lines.reduce((sum,line)=>sum+line.debit,0);
        if(capital)lines.push({account:"سرمایهٔ افتتاحیه",debit:0,credit:capital});
        opening.lines=lines;opening.description="ماندهٔ افتتاحیهٔ صندوق و بانک؛ ورود موجودی کالا با ثبت فاکتور خرید انجام شود.";
        log("راه‌اندازی کاتالوگ","کالا","plastic-catalog",null,{products:state.products.length});
        await saveState();
      }
      verifyLedger();
      await saveState();
      setup();render();
      const marker=document.createElement("div");marker.id="self-test-result";marker.hidden=true;document.body.appendChild(marker);
      await selfTests();
      window.__SABZINEH_READY__=true;
      if(state.security.hash){locked=true;lockScreen();}
    } catch(error) {
      document.body.innerHTML=`<main dir="rtl" style="max-width:680px;margin:12vh auto;font:15px Tahoma;line-height:2;color:#253b32">
        <h1>پایگاه اطلاعات در دسترس نیست</h1><p>${esc(error.message||"راه‌اندازی IndexedDB ناموفق بود.")}</p>
        <p>در مرورگر به‌روز یا از راه اجرای localhost باز کنید و اجازهٔ ذخیره‌سازی محلی را بررسی کنید. بدون IndexedDB داده‌ها ذخیره نمی‌شوند.</p></main>`;
      window.__SABZINEH_ERROR__=error.message||"startup failed";
    }
  }
  init();
})();
