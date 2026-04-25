(() => {
  "use strict";

  // =============================================================================
  // Config & DOM
  // =============================================================================

  const STORAGE_KEY = "isokoflow:v1";
  const SCHEMA_VERSION = 3;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const moneyFmt = new Intl.NumberFormat(undefined, { style: "currency", currency: guessCurrency() });
  const numberFmt = new Intl.NumberFormat(undefined);

  // =============================================================================
  // Parsing, formatting & strings
  // =============================================================================

  function guessCurrency() {
    try {
      const locale = Intl.DateTimeFormat().resolvedOptions().locale || "en-US";
      if (locale.startsWith("en-GB")) return "GBP";
      if (locale.startsWith("en-CA")) return "CAD";
      if (locale.startsWith("en-AU")) return "AUD";
      if (locale.startsWith("fr-") || locale.startsWith("de-") || locale.startsWith("es-")) return "EUR";
      return "USD";
    } catch {
      return "USD";
    }
  }

  function uid() {
    return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  }

  function todayISO() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  function parseMoneyLike(input) {
    const s = String(input ?? "").trim();
    if (!s) return null;
    const cleaned = s.replace(/[^\d.,-]/g, "");
    if (!cleaned) return null;

    const lastComma = cleaned.lastIndexOf(",");
    const lastDot = cleaned.lastIndexOf(".");
    const decimalSep = lastComma > lastDot ? "," : ".";

    const normalized = cleaned
      .replace(new RegExp(`\\${decimalSep}(?=[^${decimalSep}]*$)`), "D")
      .replace(/[.,]/g, "")
      .replace("D", ".")
      .replace(/(?!^)-/g, "");

    const n = Number(normalized);
    if (!Number.isFinite(n)) return null;
    return n;
  }

  function parseIntLike(input) {
    const s = String(input ?? "").trim();
    if (!s) return null;
    const n = Number(s.replace(/[^\d-]/g, ""));
    if (!Number.isFinite(n)) return null;
    const i = Math.floor(n);
    return i >= 0 ? i : null;
  }

  function safeText(s) {
    return String(s ?? "").replace(/\s+/g, " ").trim();
  }

  function escapeHtml(s) {
    return String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function formatDateShort(iso) {
    try {
      if (!iso) return "—";
      const [y, m, d] = iso.split("-").map((x) => Number(x));
      const dt = new Date(y, (m || 1) - 1, d || 1);
      return dt.toLocaleDateString(undefined, { month: "short", day: "2-digit" });
    } catch {
      return String(iso || "—");
    }
  }

  function formatDateTiny(iso) {
    try {
      if (!iso) return "";
      const [y, m, d] = iso.split("-").map((x) => Number(x));
      const dt = new Date(y, (m || 1) - 1, d || 1);
      return dt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    } catch {
      return "";
    }
  }

  function isoDateRangeFromToday(daysBackInclusive) {
    const base = new Date();
    return daysBackInclusive.map((daysAgo) => {
      const d = new Date(base);
      d.setDate(d.getDate() - daysAgo);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      return `${yyyy}-${mm}-${dd}`;
    });
  }

  // =============================================================================
  // State (persistence & migration)
  // =============================================================================

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyState();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") throw new Error("bad state");
      return migrateState(parsed);
    } catch {
      return emptyState();
    }
  }

  function saveState(next) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  function resetState() {
    localStorage.removeItem(STORAGE_KEY);
  }

  function emptyState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      createdAt: Date.now(),
      productsById: {},
      productIds: [],
      salesById: {},
      saleIds: [],
    };
  }

  function migrateState(state) {
    // v3 is the normalized, database-ready shape.
    if (state?.schemaVersion === SCHEMA_VERSION && state.productsById && state.salesById) return state;

    // v2/v1 stored arrays; v2 also already converted stock semantics (quantity is current stock).
    const productsArray = Array.isArray(state?.products) ? state.products : [];
    const salesArray = Array.isArray(state?.sales) ? state.sales : [];

    // Defensive support for partially normalized payloads.
    const productsByIdRaw = state?.productsById && typeof state.productsById === "object" ? state.productsById : null;
    const salesByIdRaw = state?.salesById && typeof state.salesById === "object" ? state.salesById : null;

    const products = productsByIdRaw ? Object.values(productsByIdRaw) : productsArray.slice();
    const sales = (salesByIdRaw ? Object.values(salesByIdRaw) : salesArray).map(normalizeSaleRecord);

    const next = emptyState();
    next.createdAt = typeof state?.createdAt === "number" ? state.createdAt : Date.now();
    next.migratedAt = Date.now();

    const productsSorted = products
      .filter((p) => p && typeof p === "object" && p.id)
      .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));

    for (const p of productsSorted) {
      next.productsById[p.id] = {
        ...p,
        quantity: Number.isFinite(Number(p.quantity)) ? Number(p.quantity) : 0,
      };
      next.productIds.push(p.id);
    }

    const salesSorted = sales
      .filter((s) => s && typeof s === "object" && s.id && s.productId)
      .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));

    for (const s of salesSorted) {
      next.salesById[s.id] = s;
      next.saleIds.push(s.id);
    }

    next.schemaVersion = SCHEMA_VERSION;
    return next;
  }

  // =============================================================================
  // Profit
  // =============================================================================

  function getCostPerItem(product) {
    const base = Number(product?.costPrice) || 0;
    const extra = Number(product?.extraCost) || 0;
    return base + extra;
  }

  function saleQuantity(sale) {
    return Number(sale?.quantitySold ?? sale?.qty) || 0;
  }

  function saleUnitPrice(sale) {
    return Number(sale?.sellingPrice ?? sale?.salePrice) || 0;
  }

  function calculateProfitForSale(sale, product) {
    const quantitySold = saleQuantity(sale);
    const sellingPrice = saleUnitPrice(sale);
    const costPerItem = getCostPerItem(product);
    return (sellingPrice - costPerItem) * quantitySold;
  }

  function calculateRevenueForSale(sale) {
    return saleQuantity(sale) * saleUnitPrice(sale);
  }

  function calcTotals(state) {
    const byId = productsById(state);

    let revenue = 0;
    let profit = 0;
    let units = 0;
    let salesCount = 0;

    for (const s of listSales(state)) {
      const p = byId.get(s.productId);
      if (!p) continue;
      const qty = saleQuantity(s);
      revenue += calculateRevenueForSale(s);
      profit += calculateProfitForSale(s, p);
      units += qty;
      salesCount += 1;
    }

    return { revenue, profit, units, salesCount, products: state.productIds.length };
  }

  function calculateTotalProfit(state) {
    return calcTotals(state).profit;
  }

  // =============================================================================
  // Products (domain, validation, catalog UI)
  // =============================================================================

  function listProducts(state) {
    return (state?.productIds || []).map((id) => state.productsById?.[id]).filter(Boolean);
  }

  function findProductById(state, id) {
    return state?.productsById?.[id] || null;
  }

  function upsertProduct(state, product) {
    if (!product?.id) return;
    state.productsById[product.id] = product;
    if (!state.productIds.includes(product.id)) state.productIds.push(product.id);
  }

  function listSales(state) {
    return (state?.saleIds || []).map((id) => state.salesById?.[id]).filter(Boolean);
  }

  function addSale(state, sale) {
    state.salesById[sale.id] = sale;
    state.saleIds.push(sale.id);
  }

  function productsById(state) {
    return new Map(listProducts(state).map((p) => [p.id, p]));
  }

  function sortProductsByName(products) {
    return products.slice().sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }

  function computeStock(product) {
    return Number(product?.quantity ?? 0);
  }

  function normalizeSaleRecord(s) {
    const quantitySold = Number(s?.quantitySold ?? s?.qty ?? 0);
    const sellingPrice = Number(s?.sellingPrice ?? s?.salePrice ?? 0);
    return {
      ...s,
      productId: safeText(s?.productId),
      quantitySold: Number.isFinite(quantitySold) ? quantitySold : 0,
      sellingPrice: Number.isFinite(sellingPrice) ? sellingPrice : 0,
      date: safeText(s?.date),
    };
  }

  function aggregateSoldByProduct(sales) {
    const map = new Map();
    for (const s of sales) {
      if (!s.productId) continue;
      const qty = Number(s.quantitySold) || 0;
      map.set(s.productId, (map.get(s.productId) || 0) + qty);
    }
    return map;
  }

  function validateProductForm({ name, costPrice, sellPrice, quantity, extraCost }, products) {
    if (!name) return { ok: false, message: "Please enter a product name." };
    if (costPrice == null) return { ok: false, message: "Cost price is required." };
    if (costPrice <= 0) return { ok: false, message: "Cost price must be greater than 0." };
    if (sellPrice == null) return { ok: false, message: "Selling price is required." };
    if (sellPrice <= 0) return { ok: false, message: "Selling price must be greater than 0." };
    if (quantity == null) return { ok: false, message: "Enter a valid quantity." };
    if (quantity < 0) return { ok: false, message: "Quantity cannot be negative." };
    if (extraCost < 0) return { ok: false, message: "Extra cost must be 0 or more." };
    if (sellPrice < costPrice + extraCost) {
      return { ok: false, message: "Selling price is below cost (including extra cost)." };
    }
    const exists = products.some((p) => String(p.name).toLowerCase() === name.toLowerCase());
    if (exists) return { ok: false, message: "A product with this name already exists." };
    return { ok: true };
  }

  function createProductRecord({ name, costPrice, extraCost, sellPrice, quantity }) {
    return {
      id: uid(),
      name,
      costPrice,
      extraCost,
      sellPrice,
      quantity,
      createdAt: Date.now(),
    };
  }

  function readProductFormFromDom() {
    return {
      name: safeText($("#productName")?.value),
      costPrice: parseMoneyLike($("#costPrice")?.value),
      sellPrice: parseMoneyLike($("#sellPrice")?.value),
      quantity: parseIntLike($("#quantity")?.value),
      extraCost: parseMoneyLike($("#extraCost")?.value) ?? 0,
    };
  }

  function bindProductForm(onSaved) {
    const addForm = $("#addProductForm");
    const addToast = $("#addProductToast");
    const fillExample = $("#fillProductExampleBtn");

    if (fillExample) {
      fillExample.addEventListener("click", () => {
        $("#productName").value = "Premium Rice 5kg";
        $("#costPrice").value = "12.50";
        $("#sellPrice").value = "18.00";
        $("#quantity").value = "50";
        $("#extraCost").value = "0.30";
      });
    }

    if (!addForm) return;

    addForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const state = loadState();
      const fields = readProductFormFromDom();
      const check = validateProductForm(fields, listProducts(state));
      if (!check.ok) {
        setToast(addToast, check.message, "bad");
        return;
      }

      const product = createProductRecord({
        name: fields.name,
        costPrice: fields.costPrice,
        extraCost: fields.extraCost,
        sellPrice: fields.sellPrice,
        quantity: fields.quantity,
      });
      upsertProduct(state, product);

      saveState(state);
      addForm.reset();
      setToast(addToast, "Product saved. You can record a sale now.", "good");
      onSaved();
    });
  }

  function renderProductsTable(state) {
    const tbody = $("#productsTbody");
    if (!tbody) return;

    const products = listProducts(state);
    if (!products.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="t-center subtle">No products yet.</td></tr>`;
      return;
    }

    const rows = sortProductsByName(products)
      .map((p) => {
        const costPerItem = getCostPerItem(p);
        const margin = Number(p.sellPrice) - costPerItem;
        const marginPct = Number(p.sellPrice) ? (margin / Number(p.sellPrice)) * 100 : 0;
        const stock = computeStock(p);
        const stockText = Number.isFinite(stock) ? numberFmt.format(stock) : "—";
        return `
          <tr>
            <td>
              <div style="font-weight:650">${escapeHtml(p.name)}</div>
            </td>
            <td class="t-right">${moneyFmt.format(costPerItem)}</td>
            <td class="t-right">${moneyFmt.format(Number(p.sellPrice) || 0)}</td>
            <td class="t-right">${stockText}</td>
            <td class="t-right">${moneyFmt.format(margin)} <span class="subtle">(${marginPct.toFixed(0)}%)</span></td>
          </tr>
        `;
      })
      .join("");

    tbody.innerHTML = rows;
  }

  function renderSaleProductDropdown(state) {
    const select = $("#saleProduct");
    if (!select) return;

    const current = select.value;
    const products = listProducts(state);
    const options = sortProductsByName(products)
      .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`)
      .join("");

    select.innerHTML = `<option value="" selected disabled>Select a product…</option>${options}`;
    if (current && products.some((p) => p.id === current)) select.value = current;
  }

  // =============================================================================
  // Sales (validation, recording, preview, recent list)
  // =============================================================================

  function validateSaleForm({ productId, quantitySold, date, sellingPrice }, product, stock) {
    if (!productId) return { ok: false, message: "Select a product." };
    if (quantitySold == null) return { ok: false, message: "Quantity is required." };
    if (quantitySold <= 0) return { ok: false, message: "Quantity must be greater than 0." };
    if (!date) return { ok: false, message: "Date is required." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, message: "Enter a valid date." };
    if (!product) return { ok: false, message: "Selected product was not found." };
    if (!Number.isFinite(sellingPrice)) return { ok: false, message: "Selling price is required." };
    if (sellingPrice <= 0) return { ok: false, message: "Selling price must be greater than 0." };
    if (Number.isFinite(stock) && stock - quantitySold < 0) {
      return { ok: false, message: "Not enough stock for this sale (based on product quantity)." };
    }
    return { ok: true };
  }

  function readSaleFormFromDom() {
    return {
      productId: safeText($("#saleProduct")?.value),
      quantitySold: parseIntLike($("#saleQty")?.value),
      date: safeText($("#saleDate")?.value),
      overridePrice: parseMoneyLike($("#salePriceOverride")?.value),
      note: safeText($("#saleNote")?.value),
    };
  }

  function resolveSellingPrice(product, overridePrice) {
    return overridePrice != null ? overridePrice : Number(product.sellPrice || 0);
  }

  function applySaleToInventory(product, quantitySold) {
    product.quantity = Math.max(0, Number(product.quantity || 0) - quantitySold);
  }

  function createSaleRecord({ productId, quantitySold, date, sellingPrice, note, createdAt }) {
    return {
      id: uid(),
      productId,
      quantitySold,
      date,
      sellingPrice,
      note,
      createdAt: createdAt ?? Date.now(),
    };
  }

  function bindSaleForm(onSaved) {
    const recordForm = $("#recordSaleForm");
    const recordToast = $("#recordSaleToast");

    if (!recordForm) return;

    recordForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const state = loadState();
      const fields = readSaleFormFromDom();
      const product = findProductById(state, fields.productId);
      const sellingPrice = resolveSellingPrice(product, fields.overridePrice);
      const stock = product ? computeStock(product) : NaN;

      const check = validateSaleForm(
        {
          productId: fields.productId,
          quantitySold: fields.quantitySold,
          date: fields.date,
          sellingPrice,
        },
        product,
        stock,
      );
      if (!check.ok) {
        setToast(recordToast, check.message, "bad");
        return;
      }

      applySaleToInventory(product, fields.quantitySold);
      upsertProduct(state, product);
      addSale(
        state,
        createSaleRecord({
          productId: fields.productId,
          quantitySold: fields.quantitySold,
          date: fields.date,
          sellingPrice,
          note: fields.note,
        }),
      );

      saveState(state);
      recordForm.reset();
      $("#saleDate").value = todayISO();
      setToast(recordToast, "Sale recorded. Dashboard updated.", "good");
      onSaved();
    });

    const onPreview = () => updateSalePreview(loadState());
    for (const sel of ["#saleProduct", "#saleQty", "#salePriceOverride"]) {
      const node = $(sel);
      if (node) {
        node.addEventListener("input", onPreview);
        node.addEventListener("change", onPreview);
      }
    }
  }

  function updateSalePreview(state) {
    const select = $("#saleProduct");
    const qtyEl = $("#saleQty");
    const overrideEl = $("#salePriceOverride");
    const revEl = $("#salePreviewRevenue");
    const profEl = $("#salePreviewProfit");
    if (!select || !qtyEl || !overrideEl || !revEl || !profEl) return;

    const pid = select.value;
    const qty = parseIntLike(qtyEl.value) ?? 0;
    const override = parseMoneyLike(overrideEl.value);

    const product = findProductById(state, pid);
    const unitPrice = resolveSellingPrice(product, override);
    const cost = product ? getCostPerItem(product) : 0;

    revEl.textContent = moneyFmt.format(qty * unitPrice);
    profEl.textContent = moneyFmt.format(qty * (unitPrice - cost));
  }

  function renderRecentSalesTable(state) {
    const tbody = $("#recentSalesTbody");
    if (!tbody) return;

    const sales = listSales(state);
    if (!sales.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="t-center subtle">No sales yet.</td></tr>`;
      return;
    }

    const byId = productsById(state);
    const rows = sales
      .slice()
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
      .slice(0, 10)
      .map((s) => {
        const p = byId.get(s.productId);
        const name = p ? p.name : "Unknown product";
        const qty = saleQuantity(s);
        const revenue = calculateRevenueForSale(s);
        const profit = p ? calculateProfitForSale(s, p) : 0;
        return `
          <tr>
            <td>${escapeHtml(formatDateShort(s.date))}</td>
            <td>${escapeHtml(name)}</td>
            <td class="t-right">${numberFmt.format(qty)}</td>
            <td class="t-right">${moneyFmt.format(revenue)}</td>
            <td class="t-right">${moneyFmt.format(profit)}</td>
          </tr>
        `;
      })
      .join("");
    tbody.innerHTML = rows;
  }

  function buildDemoState() {
    const p1 = {
      id: uid(),
      name: "Premium Rice 5kg",
      costPrice: 12.5,
      extraCost: 0.3,
      sellPrice: 18,
      quantity: 60,
      createdAt: Date.now() - 500000,
    };
    const p2 = {
      id: uid(),
      name: "Cooking Oil 1L",
      costPrice: 2.1,
      extraCost: 0.08,
      sellPrice: 3.35,
      quantity: 140,
      createdAt: Date.now() - 480000,
    };
    const p3 = {
      id: uid(),
      name: "Wheat Flour 2kg",
      costPrice: 2.4,
      extraCost: 0.05,
      sellPrice: 3.2,
      quantity: 90,
      createdAt: Date.now() - 470000,
    };

    const dates = isoDateRangeFromToday([6, 5, 4, 3, 2, 1, 0]);

    const sales = [
      createSaleRecord({
        productId: p1.id,
        quantitySold: 2,
        date: dates[6],
        sellingPrice: 18,
        note: "walk-in",
        createdAt: Date.now() - 450000,
      }),
      createSaleRecord({
        productId: p2.id,
        quantitySold: 7,
        date: dates[5],
        sellingPrice: 3.35,
        note: "",
        createdAt: Date.now() - 420000,
      }),
      createSaleRecord({
        productId: p3.id,
        quantitySold: 4,
        date: dates[4],
        sellingPrice: 3.2,
        note: "",
        createdAt: Date.now() - 390000,
      }),
      createSaleRecord({
        productId: p2.id,
        quantitySold: 10,
        date: dates[3],
        sellingPrice: 3.25,
        note: "promo",
        createdAt: Date.now() - 360000,
      }),
      createSaleRecord({
        productId: p1.id,
        quantitySold: 1,
        date: dates[2],
        sellingPrice: 18,
        note: "",
        createdAt: Date.now() - 330000,
      }),
      createSaleRecord({
        productId: p3.id,
        quantitySold: 3,
        date: dates[1],
        sellingPrice: 3.2,
        note: "",
        createdAt: Date.now() - 300000,
      }),
      createSaleRecord({
        productId: p1.id,
        quantitySold: 2,
        date: dates[0],
        sellingPrice: 18,
        note: "",
        createdAt: Date.now() - 270000,
      }),
    ];

    return migrateState({ products: [p1, p2, p3], sales, createdAt: Date.now() });
  }

  // =============================================================================
  // Dashboard (KPIs, chart, health checklist)
  // =============================================================================

  function renderKpis(state) {
    const totals = calcTotals(state);
    const profitEl = $("#kpiProfit");
    const salesCountEl = $("#kpiSalesCount");
    const productsEl = $("#kpiProducts");
    if (profitEl) profitEl.textContent = moneyFmt.format(calculateTotalProfit(state));
    if (salesCountEl) salesCountEl.textContent = numberFmt.format(totals.salesCount);
    if (productsEl) productsEl.textContent = numberFmt.format(totals.products);

    const badge = $("#profitBadge");
    if (badge) {
      if (totals.profit > 0) {
        badge.textContent = "Healthy";
        badge.classList.add("badge--good");
      } else {
        badge.textContent = totals.profit === 0 ? "Starting" : "Attention";
        badge.classList.remove("badge--good");
      }
    }
  }

  function renderChecklist(state) {
    const totals = calcTotals(state);
    const checks = {
      "has-products": state.productIds.length > 0,
      "has-sales": state.saleIds.length > 0,
      "profit-positive": totals.profit > 0,
    };
    for (const li of $$("#healthChecklist .checklist__item")) {
      const key = li.dataset.check;
      li.classList.toggle("is-ok", Boolean(checks[key]));
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function renderProfitChart(state) {
    const canvas = $("#profitChart");
    const caption = $("#chartCaption");
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const byId = productsById(state);
    const entries = listSales(state)
      .slice()
      .sort((a, b) => (a.date || "").localeCompare(b.date || ""))
      .slice(-7)
      .map((s) => {
        const p = byId.get(s.productId);
        const profit = p ? calculateProfitForSale(s, p) : 0;
        return { date: s.date, profit };
      });

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const pad = 12;
    const innerW = w - pad * 2;
    const innerH = h - pad * 2;

    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "rgba(110,168,255,.08)");
    bg.addColorStop(1, "rgba(138,116,255,.06)");
    ctx.fillStyle = bg;
    roundRect(ctx, 0, 0, w, h, 14);
    ctx.fill();

    ctx.strokeStyle = "rgba(255,255,255,.10)";
    ctx.lineWidth = 1;
    roundRect(ctx, 0.5, 0.5, w - 1, h - 1, 14);
    ctx.stroke();

    if (!entries.length) {
      ctx.fillStyle = "rgba(255,255,255,.70)";
      ctx.font = "600 14px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto";
      ctx.fillText("No profit entries yet", pad + 4, pad + 22);
      ctx.fillStyle = "rgba(255,255,255,.50)";
      ctx.font = "12px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto";
      ctx.fillText("Record sales to populate this chart.", pad + 4, pad + 42);
      if (caption) caption.textContent = "Record sales to populate this chart.";
      return;
    }

    if (caption) caption.textContent = "Showing profit for your most recent entries.";

    const values = entries.map((e) => e.profit);
    const maxAbs = Math.max(1, ...values.map((v) => Math.abs(v)));
    const baselineY = pad + innerH * 0.62;
    const scale = (innerH * 0.45) / maxAbs;

    ctx.strokeStyle = "rgba(255,255,255,.12)";
    ctx.beginPath();
    ctx.moveTo(pad + 6, baselineY);
    ctx.lineTo(pad + innerW - 6, baselineY);
    ctx.stroke();

    const gap = 10;
    const barW = Math.max(18, Math.floor((innerW - gap * (entries.length - 1)) / entries.length));
    const startX = pad + Math.floor((innerW - (barW * entries.length + gap * (entries.length - 1))) / 2);

    for (let i = 0; i < entries.length; i++) {
      const { date, profit } = entries[i];
      const x = startX + i * (barW + gap);
      const barH = Math.max(2, Math.round(Math.abs(profit) * scale));
      const isGood = profit >= 0;
      const y = isGood ? baselineY - barH : baselineY;

      const g = ctx.createLinearGradient(x, y, x, y + barH);
      if (isGood) {
        g.addColorStop(0, "rgba(46,229,157,.95)");
        g.addColorStop(1, "rgba(46,229,157,.18)");
      } else {
        g.addColorStop(0, "rgba(255,107,122,.92)");
        g.addColorStop(1, "rgba(255,107,122,.18)");
      }

      ctx.fillStyle = g;
      roundRect(ctx, x, y, barW, barH, 10);
      ctx.fill();

      ctx.fillStyle = "rgba(255,255,255,.58)";
      ctx.font = "11px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto";
      const label = formatDateTiny(date);
      const tw = ctx.measureText(label).width;
      ctx.fillText(label, x + (barW - tw) / 2, pad + innerH + 18);
    }

    ctx.fillStyle = "rgba(255,255,255,.82)";
    ctx.font = "700 13px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto";
    ctx.fillText(`Net: ${moneyFmt.format(calculateTotalProfit(state))}`, pad + 10, pad + 22);
  }

  // =============================================================================
  // UI shell (toast, nav, toolbar, bootstrap)
  // =============================================================================

  function setToast(el, message, variant) {
    if (!el) return;
    el.hidden = false;
    el.classList.remove("is-good", "is-bad");
    if (variant === "good") el.classList.add("is-good");
    if (variant === "bad") el.classList.add("is-bad");
    el.textContent = message;
    window.clearTimeout(el.__t);
    el.__t = window.setTimeout(() => {
      el.hidden = true;
    }, 3200);
  }

  function setActiveRoute(route) {
    for (const r of $$(".route")) r.classList.toggle("is-active", r.dataset.route === route);
    for (const a of $$(".nav__link")) a.classList.toggle("is-active", a.dataset.route === route);

    const title = $("#pageTitle");
    const subtitle = $("#pageSubtitle");
    if (route === "dashboard") {
      title.textContent = "Dashboard";
      subtitle.textContent = "Profit overview and recent activity.";
    } else if (route === "products") {
      title.textContent = "Products";
      subtitle.textContent = "Create and manage your product catalog.";
    } else if (route === "sales") {
      title.textContent = "Sales";
      subtitle.textContent = "Record sales entries to compute profit and revenue.";
    }
  }

  function closeMobileNav() {
    const sidebar = $("#sidebar");
    const backdrop = $("#backdrop");
    const toggle = $("#navToggle");
    if (!sidebar || !backdrop || !toggle) return;
    sidebar.classList.remove("is-open");
    backdrop.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
  }

  function openMobileNav() {
    const sidebar = $("#sidebar");
    const backdrop = $("#backdrop");
    const toggle = $("#navToggle");
    if (!sidebar || !backdrop || !toggle) return;
    sidebar.classList.add("is-open");
    backdrop.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
  }

  function isDesktop() {
    return window.matchMedia("(min-width: 1040px)").matches;
  }

  function routeFromHash() {
    const hash = (location.hash || "#dashboard").replace("#", "");
    if (hash === "dashboard") return "dashboard";
    if (hash === "products") return "products";
    if (hash === "sales") return "sales";
    return "dashboard";
  }

  function bindNav() {
    const navToggle = $("#navToggle");
    const backdrop = $("#backdrop");
    if (navToggle) {
      navToggle.addEventListener("click", () => {
        const expanded = navToggle.getAttribute("aria-expanded") === "true";
        if (expanded) closeMobileNav();
        else openMobileNav();
      });
    }
    if (backdrop) backdrop.addEventListener("click", closeMobileNav);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeMobileNav();
    });

    for (const link of $$("[data-route]")) {
      link.addEventListener("click", () => {
        const route = link.getAttribute("data-route");
        if (!route) return;
        if (!isDesktop()) closeMobileNav();
        setActiveRoute(route);
      });
    }

    window.addEventListener("hashchange", () => setActiveRoute(routeFromHash()));
    window.addEventListener("resize", () => {
      if (isDesktop()) closeMobileNav();
    });
  }

  function bindToolbar(refreshAll) {
    const seedBtn = $("#seedDemoBtn");
    const clearBtn = $("#clearDataBtn");

    if (seedBtn) {
      seedBtn.addEventListener("click", () => {
        saveState(buildDemoState());
        refreshAll();
        setActiveRoute("dashboard");
        location.hash = "#dashboard";
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        resetState();
        refreshAll();
        setActiveRoute("dashboard");
        location.hash = "#dashboard";
      });
    }
  }

  function hydrateHeader() {
    const year = $("#year");
    if (year) year.textContent = String(new Date().getFullYear());

    const todayPill = $("#todayPill");
    if (todayPill) {
      const now = new Date();
      todayPill.textContent = now.toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "2-digit",
      });
    }

    const saleDate = $("#saleDate");
    if (saleDate && !saleDate.value) saleDate.value = todayISO();
  }

  function refreshAll() {
    const state = loadState();
    renderKpis(state);
    renderProductsTable(state);
    renderRecentSalesTable(state);
    renderSaleProductDropdown(state);
    renderChecklist(state);
    renderProfitChart(state);
    updateSalePreview(state);
  }

  function boot() {
    hydrateHeader();
    bindNav();
    bindProductForm(refreshAll);
    bindSaleForm(refreshAll);
    bindToolbar(refreshAll);

    setActiveRoute(routeFromHash());
    refreshAll();
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
