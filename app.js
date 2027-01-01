/* ==========================================================================
   MAPVON Pharmacy Module — Editorial SaaS Redesign Controller
   100% PDF Scope · Integer-Paise Math · Minimal Icons · Bespoke Visuals
   ========================================================================== */

(() => {
  const D = window.MAPVON_DATA;

  const state = {
    role: "owner", // "owner" | "staff"
    activeScreen: "dashboard",
    screenTabs: {
      sale: "new",
      purchase: "new",
      daily: "cash",
      payments: "receipt",
      ledger: "product",
      mis: "doctor-product",
      statutory: "stock",
      masters: "products",
    },
    chartRange: "7",
    saleDraft: null,
    heldBills: [],
    selectedSaleRowIdx: 0,
    purchaseDraft: null,
    selectedPatientId: "c1",
    selectedPatientBillId: "s1",
    ledgerProductId: "p9",
    ledgerBatchId: "",
    ledgerFrom: "2026-12-01",
    ledgerTo: D.TODAY,
    dailyCashDate: D.TODAY,
    dailyPageFrom: D.TODAY,
    dailyPageTo: D.TODAY,
    billsFilterDate: D.TODAY,
    billsSearch: "",
    f4SelectedIndex: 0,
    f4Results: [],
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (str) =>
    String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const toast = (msg, tone = "default") => {
    const wrap = $("#toast-container");
    const el = document.createElement("div");
    el.className = `toast ${tone === "danger" ? "toast-danger" : tone === "success" ? "toast-success" : ""}`;
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  };

  const getProductById = (id) => D.products.find((p) => p.id === id);
  const getBatchesForProduct = (productId) =>
    D.batches
      .filter((b) => b.productId === productId)
      .sort((a, b) => (D.expiryEndDate(a.expiry)?.getTime() || 0) - (D.expiryEndDate(b.expiry)?.getTime() || 0));

  const getProductTotalStock = (productId) =>
    D.batches
      .filter((b) => b.productId === productId && D.daysUntilExpiry(b.expiry) >= 0)
      .reduce((acc, b) => acc + b.qtyUnits, 0);

  const isExpired = (mmYy) => D.daysUntilExpiry(mmYy) < 0;
  const isExpiringSoon = (mmYy) => {
    const days = D.daysUntilExpiry(mmYy);
    return days >= 0 && days <= D.settings.expiryWarnDays;
  };

  const nextNumber = (prefix, startNum, existingList) =>
    `${prefix}/26-27/${String(startNum + existingList.length + 1).padStart(4, "0")}`;

  const initSaleDraft = () => {
    const firstUnexpired = D.batches.find((b) => b.productId === "p1" && !isExpired(b.expiry)) || D.batches[1];
    state.saleDraft = {
      editingId: null,
      invoicePreview: nextNumber("SL", D.settings.startNumbers.sale, D.sales),
      date: D.TODAY,
      type: "Cash",
      customerId: "c_cash",
      customerCode: "C",
      customerName: "CASH",
      customerPhone: "",
      customerAddress: "",
      doctorId: "",
      addPaise: 0,
      billDiscPaise: 0,
      cashGivenPaise: 0,
      lines: [{ productId: "p1", batchId: firstUnexpired.id, qtyUnits: 15, freeUnits: 0, discPct: 0 }],
    };
    state.selectedSaleRowIdx = 0;
  };

  const initPurchaseDraft = () => {
    state.purchaseDraft = {
      noPreview: nextNumber("PR", D.settings.startNumbers.purchase, D.purchases),
      vendorId: "v1",
      date: D.TODAY,
      type: "Credit",
      supplierBillNo: "",
      supplierBillDate: D.TODAY,
      addDebitNotePaise: 0,
      addRoundingPaise: 0,
      lessCreditNotePaise: 0,
      lessDiscountPaise: 0,
      lessOtherPaise: 0,
      lessRoundingPaise: 0,
      dnAdjustments: [{ dnNo: "", date: "", amountPaise: 0, adjAmt1: 0, adjAmt2: 0, adjAmt3: 0, adjAmt4: 0 }],
      note: "",
      printedBillPaise: 0,
      lines: [
        { productId: "p1", batchNo: "DL2701", hsn: "30049099", exp: "11/28", discPct: 0, qtyPacks: 10, freePacks: 1, mrpPaise: 3500, ratePaise: 2400, gstRate: 5 },
      ],
    };
  };

  initSaleDraft();
  initPurchaseDraft();

  const computeSaleDraftTotals = (draft) => {
    const computedLines = draft.lines.map((line) => {
      const prod = getProductById(line.productId);
      const batch = D.batches.find((b) => b.id === line.batchId);
      const upp = prod?.unitsPerPack || 1;
      const mrp = batch ? batch.mrpPerPackPaise : 0;
      const qty = Math.max(0, Number(line.qtyUnits) || 0);
      const discPct = Math.max(0, Math.min(100, Number(line.discPct) || 0));
      const gross = D.roundHalfUp((qty * mrp) / upp);
      const lineDisc = D.roundHalfUp((gross * discPct) / 100);
      const afterLineDisc = gross - lineDisc;
      const costAmount = D.roundHalfUp(qty * (batch?.costPerUnitPaise || 0));
      return { ...line, prod, batch, mrp, upp, gross, lineDisc, afterLineDisc, costAmount, gstRate: prod?.gstRate ?? 5 };
    });

    const shares = D.splitBillDiscount(computedLines.map((l) => l.afterLineDisc), draft.billDiscPaise || 0);
    let totalGross = 0, totalLineDisc = 0, totalTaxable = 0, totalCgst = 0, totalSgst = 0, totalNet = 0, totalCost = 0;

    computedLines.forEach((l, idx) => {
      l.billDiscShare = shares[idx] || 0;
      l.net = Math.max(0, l.afterLineDisc - l.billDiscShare);
      l.taxable = D.roundHalfUp((l.net * 100) / (100 + l.gstRate));
      l.gst = l.net - l.taxable;
      l.cgst = D.roundHalfUp(l.gst / 2);
      l.sgst = l.gst - l.cgst;
      totalGross += l.gross;
      totalLineDisc += l.lineDisc;
      totalTaxable += l.taxable;
      totalCgst += l.cgst;
      totalSgst += l.sgst;
      totalNet += l.net;
      totalCost += l.costAmount;
    });

    let finalNet = totalNet + (draft.addPaise || 0);
    if (D.settings.roundSale === "nearest") finalNet = Math.round(finalNet / 100) * 100;

    return { lines: computedLines, totalGross, totalLineDisc, billDiscPaise: draft.billDiscPaise || 0, totalTaxable, totalCgst, totalSgst, totalGst: totalCgst + totalSgst, finalNet, totalCost, itemsCount: computedLines.length };
  };

  const computePurchaseDraftTotals = (draft) => {
    const vendor = D.vendors.find((v) => v.id === draft.vendorId);
    const isIntraState = !vendor || vendor.state.toLowerCase() === D.settings.state.toLowerCase();

    const lines = draft.lines.map((line) => {
      const prod = getProductById(line.productId);
      const qty = Math.max(0, Number(line.qtyPacks) || 0);
      const free = Math.max(0, Number(line.freePacks) || 0);
      const rate = Math.max(0, Number(line.ratePaise) || 0);
      const mrp = Math.max(0, Number(line.mrpPaise) || 0);
      const discPct = Math.max(0, Math.min(100, Number(line.discPct) || 0));
      const gross = qty * rate;
      const disc = D.roundHalfUp((gross * discPct) / 100);
      const taxable = gross - disc;
      const upp = prod?.unitsPerPack || 1;
      const totalUnits = (qty + free) * upp;
      const costPerUnit = totalUnits > 0 ? taxable / totalUnits : 0;
      return { ...line, prod, taxable, totalUnits, costPerUnit, mrp, rate, isIntraState };
    });

    const taxableSum = lines.reduce((s, l) => s + l.taxable, 0);
    const byRate = {};
    lines.forEach((l) => {
      const r = Number(l.gstRate) || 0;
      byRate[r] = (byRate[r] || 0) + l.taxable;
    });

    let cgst = 0, sgst = 0, igst = 0;
    Object.entries(byRate).forEach(([rateStr, taxVal]) => {
      const r = Number(rateStr);
      if (isIntraState) {
        cgst += D.roundHalfUp((taxVal * (r / 2)) / 100);
        sgst += D.roundHalfUp((taxVal * (r / 2)) / 100);
      } else {
        igst += D.roundHalfUp((taxVal * r) / 100);
      }
    });

    const addTotal = (draft.addDebitNotePaise || 0) + cgst + sgst + igst + (draft.addRoundingPaise || 0);
    const lessTotal = (draft.lessCreditNotePaise || 0) + (draft.lessDiscountPaise || 0) + (draft.lessOtherPaise || 0) + (draft.lessRoundingPaise || 0);
    const netAmount = taxableSum + addTotal - lessTotal;

    return { vendor, isIntraState, lines, taxableSum, cgst, sgst, igst, addTotal, lessTotal, netAmount, diffPaise: netAmount - (draft.printedBillPaise || 0) };
  };

  const computeDailyCashForDate = (dateIso) => {
    const prevRecord = D.cashDays.find((c) => c.date < dateIso);
    const openingPaise = dateIso === "2026-12-29" ? D.settings.firstOpeningCashPaise : prevRecord?.closingPaise ?? D.settings.firstOpeningCashPaise;
    const cashSales = D.sales.filter((s) => !s.cancelled && s.date === dateIso && s.type === "Cash").reduce((a, b) => a + b.netPaise, 0);
    const cashReceipts = D.moneyEntries.filter((m) => m.date === dateIso && m.kind === "receipt").reduce((a, b) => a + b.amountPaise, 0);
    const otherCashIn = D.moneyEntries.filter((m) => m.date === dateIso && m.kind === "cashIn").reduce((a, b) => a + b.amountPaise, 0);
    const cashPurchases = D.purchases.filter((p) => !p.cancelled && p.date === dateIso && p.type === "Cash").reduce((a, b) => a + b.netPaise, 0);
    const vendorPayments = D.moneyEntries.filter((m) => m.date === dateIso && m.kind === "payment").reduce((a, b) => a + b.amountPaise, 0);
    const expenses = D.moneyEntries.filter((m) => m.date === dateIso && m.kind === "expense").reduce((a, b) => a + b.amountPaise, 0);
    const cashRefunds = D.saleReturns.filter((r) => r.date === dateIso && r.billType === "Cash").reduce((a, b) => a + b.totalPaise, 0);
    const totalIn = openingPaise + cashSales + cashReceipts + otherCashIn;
    const totalOut = cashPurchases + vendorPayments + expenses + cashRefunds;
    const closingPaise = totalIn - totalOut;
    const savedDay = D.cashDays.find((c) => c.date === dateIso);
    const countedPaise = savedDay?.countedCashPaise ?? closingPaise;
    return { openingPaise, cashSales, cashReceipts, otherCashIn, cashPurchases, vendorPayments, expenses, cashRefunds, totalIn, totalOut, closingPaise, countedPaise, diffPaise: countedPaise - closingPaise };
  };

  const SCREEN_TITLES = {
    dashboard: "Dashboard",
    sale: "Sale / Sale Return",
    purchase: "Purchase / Purchase Return",
    daily: "Daily Cash & Daily Page",
    payments: "Receipts / Payments",
    ledger: "Product Ledger / Batchwise",
    patients: "Patient Bills",
    mis: "MIS Reports",
    statutory: "Stock, Expiry, GST & H1",
    masters: "Masters & Settings",
  };

  const syncRoleChrome = () => {
    const isOwner = state.role === "owner";
    $("#sidebar-user-name").textContent = isOwner ? "Dr. Rajesh Kulkarni" : "Sneha Patil";
    $("#sidebar-user-role").textContent = isOwner ? "Owner · On shift" : "Staff · On shift";
    $("#sidebar-avatar").querySelector("span").textContent = isOwner ? "RK" : "SP";
    $$(".role-pill-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.switchRole === state.role));
  };

  const navigate = (screen, subTab = null) => {
    state.activeScreen = screen;
    if (subTab && state.screenTabs[screen] !== undefined) state.screenTabs[screen] = subTab;
    $$(".nav-item").forEach((el) => el.classList.toggle("active", el.dataset.screen === screen));
    $("#topbar-title").textContent = SCREEN_TITLES[screen] || "Dashboard";
    closeMobileSidebar();
    renderScreen();
  };

  // ---------- Bespoke Dashboard Visualizations (3-Col / 2-Row Editorial Grid) ----------
  const renderRadialAlertsGauge = (healthyPct) => {
    const ticks = 22;
    const cx = 130, cy = 132, r1 = 86, r2 = 112;
    const activeCount = Math.round((healthyPct / 100) * ticks);
    const segments = [];
    for (let i = 0; i < ticks; i++) {
      const angle = Math.PI + (i / (ticks - 1)) * Math.PI;
      const x1 = cx + r1 * Math.cos(angle);
      const y1 = cy + r1 * Math.sin(angle);
      const x2 = cx + r2 * Math.cos(angle);
      const y2 = cy + r2 * Math.sin(angle);
      const on = i < activeCount;
      segments.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${on ? "#E53935" : "rgba(21,21,24,0.11)"}" stroke-width="6.5" stroke-linecap="round" />`);
    }
    return `
      <div class="radial-arch-large" data-nav="statutory" data-tab="stock">
        <svg viewBox="0 0 260 156" aria-hidden="true">${segments.join("")}</svg>
        <div class="radial-arch-readout">
          <strong>${healthyPct}%</strong>
          <span>Batch Health</span>
        </div>
      </div>`;
  };

  const renderSegMeter = (label, count, maxRef, toneClass, navTab) => `
      <div class="seg-meter-row" data-nav="statutory" data-tab="${navTab}">
        <div class="seg-meter-head">
          <span><i class="alert-dot ${toneClass}"></i> ${label}</span>
          <strong>${count}</strong>
        </div>
      </div>`;

  // Smooth Cubic Bezier path helper for "User Activity Trends" curve style
  const smoothCurvePath = (pts) => {
    if (pts.length === 0) return "";
    if (pts.length === 1) return `M ${pts[0].x},${pts[0].y}`;
    let d = `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const mx = (p0.x + p1.x) / 2;
      d += ` C ${mx.toFixed(1)},${p0.y.toFixed(1)} ${mx.toFixed(1)},${p1.y.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`;
    }
    return d;
  };

  const renderActivityTrendsChart = (series, showProfit) => {
    const w = 740, h = 242, padL = 50, padR = 16, padT = 18, padB = 28;
    const maxVal = Math.max(...series.map((s) => s.salesPaise), 100000) * 1.15;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const stepX = series.length > 1 ? innerW / (series.length - 1) : 0;

    const toX = (i) => padL + i * stepX;
    const toY = (val) => padT + (1 - val / maxVal) * innerH;

    const salesPts = series.map((s, i) => ({ x: toX(i), y: toY(s.salesPaise) }));
    const profitPts = series.map((s, i) => ({ x: toX(i), y: toY(Math.max(0, s.salesPaise - s.costPaise)) }));

    const salesCurve = smoothCurvePath(salesPts);
    const salesArea = `${salesCurve} L ${salesPts[salesPts.length - 1].x.toFixed(1)},${(padT + innerH).toFixed(1)} L ${salesPts[0].x.toFixed(1)},${(padT + innerH).toFixed(1)} Z`;
    const profitCurve = showProfit ? smoothCurvePath(profitPts) : "";

    const peakIdx = series.reduce((best, cur, idx, arr) => (cur.salesPaise > arr[best].salesPaise ? idx : best), 0);
    const peak = series[peakIdx];
    const peakSalesPt = salesPts[peakIdx];
    const peakProfitPt = profitPts[peakIdx];
    const peakProfit = peak.salesPaise - peak.costPaise;

    const ticks = [0, 0.25, 0.5, 0.75, 1];
    const totalPeriodSales = series.reduce((a, b) => a + b.salesPaise, 0);

    return `
      <div class="activity-hero-row">
        <div class="activity-hero-val">${D.paiseToINR(totalPeriodSales)}</div>
        <div class="activity-legend">
          <span class="legend-item"><span class="legend-ring"></span> Sales</span>
          ${showProfit ? `<span class="legend-item"><span class="legend-ring legend-ring-dark"></span> Gross Profit (Owner)</span>` : ""}
        </div>
      </div>
      <div class="chart-wrap">
        <svg viewBox="0 0 ${w} ${h}" class="chart-svg" role="img" aria-label="Sales and profit trends">
          <defs>
            <linearGradient id="activityCoralFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#E53935" stop-opacity="0.22"/>
              <stop offset="100%" stop-color="#E53935" stop-opacity="0.01"/>
            </linearGradient>
          </defs>
          ${ticks
        .map((t) => {
          const y = padT + (1 - t) * innerH;
          return `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="rgba(21,21,24,0.10)" stroke-dasharray="2 3" />
                      <text x="${padL - 10}" y="${y + 4}" text-anchor="end" font-size="11" fill="#8C867F">₹${Math.round((maxVal * t) / 100000)}k</text>`;
        })
        .join("")}
          <path d="${salesArea}" fill="url(#activityCoralFill)"></path>
          <path d="${salesCurve}" fill="none" stroke="#E53935" stroke-width="2.6" stroke-linecap="round"></path>
          ${showProfit ? `<path d="${profitCurve}" fill="none" stroke="#151518" stroke-width="2" stroke-dasharray="4 4" stroke-linecap="round"></path>` : ""}
          <line x1="${peakSalesPt.x}" y1="${peakSalesPt.y}" x2="${peakSalesPt.x}" y2="${padT + innerH}" stroke="rgba(229,57,53,0.45)" stroke-width="1.5" />
          <circle cx="${peakSalesPt.x}" cy="${peakSalesPt.y}" r="4.5" fill="#fff" stroke="#E53935" stroke-width="2.5"></circle>
          ${showProfit ? `<circle cx="${peakProfitPt.x}" cy="${peakProfitPt.y}" r="4" fill="#fff" stroke="#151518" stroke-width="2.2"></circle>` : ""}
          ${series
        .map((s, i) => {
          const showLbl = series.length <= 8 || i % 3 === 0 || i === series.length - 1;
          return `
                ${showLbl ? `<text x="${toX(i)}" y="${h - 6}" text-anchor="middle" font-size="11" fill="#8C867F">${D.formatDateDisplay(s.date).slice(0, 5)}</text>` : ""}
                <circle cx="${toX(i)}" cy="${toY(s.salesPaise)}" r="7" fill="transparent" data-chart-idx="${i}" style="cursor:pointer"></circle>
              `;
        })
        .join("")}
        </svg>
      </div>`;
  };

  // Used on MIS Profit Datewise
  const renderDashlyChart = (series, showProfit) => renderActivityTrendsChart(series, showProfit);

  // ---------- Screen 2: Dashboard (3-Column, 2-Row Editorial Grid) ----------
  const renderDashboard = () => {
    const isOwner = state.role === "owner";
    const todaySales = D.sales.filter((s) => !s.cancelled && s.date === D.TODAY);
    const todaySalesTotal = todaySales.reduce((a, b) => a + b.netPaise, 0);
    const todayTaxable = todaySales.reduce((a, b) => a + b.taxablePaise, 0);
    const todayCost = todaySales.reduce((a, b) => a + b.costPaise, 0);
    const todayProfit = todayTaxable - todayCost;
    const cashInfo = computeDailyCashForDate(D.TODAY);

    const expiredBatches = D.batches.filter((b) => isExpired(b.expiry) && b.qtyUnits > 0);
    const expiring90Batches = D.batches.filter((b) => isExpiringSoon(b.expiry) && b.qtyUnits > 0);
    const lowStockProds = D.products.filter((p) => getProductTotalStock(p.id) <= p.reorderLevel);
    const totalBatches = Math.max(1, D.batches.length);
    const healthyPct = Math.max(0, Math.round(((totalBatches - expiredBatches.length - expiring90Batches.length) / totalBatches) * 100));

    const custBills = D.sales.filter((s) => !s.cancelled).map((s) => ({ ...s, st: D.getBillStatus(s.netPaise, s.returnedPaise, s.paidPaise) })).filter((s) => s.st.balance > 0);
    const vendBills = D.purchases.filter((p) => !p.cancelled).map((p) => ({ ...p, st: D.getBillStatus(p.netPaise, p.returnedPaise, p.paidPaise) })).filter((p) => p.st.balance > 0);
    const allOut = [...custBills, ...vendBills];
    const sumTotalOut = allOut.reduce((a, b) => a + b.netPaise, 0);
    const sumPaidOut = allOut.reduce((a, b) => a + b.paidPaise, 0);
    const paidPct = sumTotalOut > 0 ? Math.round((sumPaidOut / sumTotalOut) * 100) : 100;

    const sliceLen = state.chartRange === "7" ? 7 : D.dailyTrendSeries.length;
    const series = D.dailyTrendSeries.slice(-sliceLen);

    return `
      <div class="screen-stack">
        <div class="screen-head">
          <div class="screen-title-wrap">
            <h1>${isOwner ? "Welcome back, Mr. Kulkarni" : "Counter Shift — Sneha Patil"}</h1>
            <p>${esc(D.settings.shopName)} · ${D.formatDateDisplay(D.TODAY)}</p>
          </div>
        </div>

        <!-- ROW 1 (3 Columns): Cols 1-2 = Sales & Profit Activity Trends | Col 3 = Matte Black Large Arch Alerts -->
        <div class="dash-row-1">
          <section class="card dash-chart-span2" aria-labelledby="dash-chart-h">
            <div class="card-header" style="margin-bottom:6px">
              <div>
                <h2 id="dash-chart-h">${isOwner ? "Sales &amp; Profit Trends" : "Sales Trends"}</h2>
                <p class="card-subtitle">${isOwner ? "Last " + state.chartRange + " days (excl. GST vs gross profit) · Click arrow for MIS Profit" : "Last " + state.chartRange + " days sales · Gross profit restricted to Owner"}</p>
              </div>
              <div style="display:flex;align-items:center;gap:8px">
                <div class="tab-bar">
                  <button type="button" class="tab-btn ${state.chartRange === "7" ? "active" : ""}" data-chart-range="7">7 Days</button>
                  <button type="button" class="tab-btn ${state.chartRange === "30" ? "active" : ""}" data-chart-range="30">30 Days</button>
                </div>
                <button type="button" class="link-arrow-pill" data-nav="${isOwner ? "mis" : "daily"}" data-tab="${isOwner ? "profit-date" : "page"}">${isOwner ? "MIS Profit ↗" : "Daily Page ↗"}</button>
              </div>
            </div>
            ${renderActivityTrendsChart(series, isOwner)}
          </section>

          <section class="card card-alerts-glass dash-alerts-col" aria-labelledby="dash-alerts-h">
            <div class="card-header" style="margin-bottom:4px">
              <div>
                <h2 id="dash-alerts-h">Stock &amp; Expiry Alerts</h2>
                <p class="card-subtitle">FEFO guardrails · Click for Stock report</p>
              </div>
              <button type="button" class="link-arrow-pill" data-nav="statutory" data-tab="stock">Stock ↗</button>
            </div>
            ${renderRadialAlertsGauge(healthyPct)}
            <div class="seg-meter-list">
              ${renderSegMeter("Expired (Blocked)", expiredBatches.length, 6, "on-red", "expiry")}
              ${renderSegMeter(`Expiring ≤ ${D.settings.expiryWarnDays} Days`, expiring90Batches.length, 6, "on-amber", "expiry")}
              ${renderSegMeter("Low Stock Items", lowStockProds.length, 8, "on-white", "stock")}
            </div>
          </section>
        </div>

        <!-- ROW 2 (3-Part Compact Strip): Col 1 = 2 Stacked Today Cards | Col 2 = Outstanding | Col 3 = Counter & Compliance Shortcuts -->
        <div class="dash-row-2">
          <div class="dash-today-stack">
            <!-- Stacked Card 1: Today's Sales & Bill Count -->
            <section class="card card-sand today-mini-card" data-nav="daily" data-tab="page" aria-labelledby="today-sales-h">
              <div class="card-header">
                <div>
                  <h2 id="today-sales-h">Today — Sales</h2>
                </div>
                <span class="link-arrow-pill">Daily Page ↗</span>
              </div>
              <div class="today-pair">
                <div class="today-stat">
                  <span>Sales</span>
                  <strong>${D.paiseToINR(todaySalesTotal)}</strong>
                  <small>Net billed today</small>
                </div>
                <div class="today-stat">
                  <span>Bill Count</span>
                  <strong>${todaySales.length}</strong>
                  <small>${todaySales.filter((x) => x.type === "Cash").length} cash · ${todaySales.filter((x) => x.type === "Credit").length} credit</small>
                </div>
              </div>
            </section>

            <!-- Stacked Card 2: Cash in Drawer & Gross Profit (Owner) -->
            <section class="card today-mini-card" data-nav="daily" data-tab="cash" aria-labelledby="today-cash-h">
              <div class="card-header">
                <div>
                  <h2 id="today-cash-h">Today — Drawer</h2>
                </div>
                <span class="link-arrow-pill">Daily Cash ↗</span>
              </div>
              <div class="today-pair">
                <div class="today-stat">
                  <span>Cash in Drawer</span>
                  <strong>${D.paiseToINR(cashInfo.closingPaise)}</strong>
                  <small>Opening ${D.paiseToINR(cashInfo.openingPaise)}</small>
                </div>
                ${isOwner
        ? `<div class="today-stat" data-nav="mis" data-tab="profit-date">
                        <span>Gross Profit</span>
                        <strong style="color:var(--accent)">${D.paiseToINR(todayProfit)}</strong>
                        <small>Owner · excl. GST</small>
                      </div>`
        : `<div class="today-stat">
                        <span>Role Mode</span>
                        <strong>Staff</strong>
                        <small>Profit Owner-only</small>
                      </div>`
      }
              </div>
            </section>
          </div>

          <!-- Row 2 Middle: Outstanding Bills -->
          <section class="card dash-outstanding-card" aria-labelledby="dash-out-h">
            <div>
              <div class="card-header">
                <div>
                  <h2 id="dash-out-h">Outstanding Bills</h2>
                  <p class="card-subtitle">Unpaid &amp; Part paid (Customer &amp; Vendor)</p>
                </div>
                <button type="button" class="link-arrow-pill" data-nav="payments" data-tab="outstanding">Receive / Pay ↗</button>
              </div>
              <div class="prop-bar" title="Paid ${paidPct}% vs Balance ${100 - paidPct}%">
                <span class="prop-paid" style="width:${paidPct}%"></span>
                <span class="prop-unpaid" style="width:${100 - paidPct}%"></span>
              </div>
              <div class="table-scroll">
                <table class="data-table data-table-compact">
                  <thead>
                    <tr>
                      <th>Party &amp; Bill</th>
                      <th class="num">Total</th>
                      <th class="num">Paid</th>
                      <th class="num">Balance</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${custBills
        .slice(0, 2)
        .map(
          (b) => `<tr class="clickable" data-nav="payments" data-tab="receipt">
                          <td><strong>${esc(b.customerName)}</strong> <small class="mono">${esc(b.no)}</small></td>
                          <td class="num">${D.paiseToINR(b.netPaise)}</td>
                          <td class="num">${D.paiseToINR(b.paidPaise)}</td>
                          <td class="num"><strong>${D.paiseToINR(b.st.balance)}</strong></td>
                          <td><span class="status-pill ${b.st.className}">${b.st.label}</span></td>
                        </tr>`
        )
        .join("")}
                    ${vendBills
        .slice(0, 1)
        .map(
          (b) => `<tr class="clickable" data-nav="payments" data-tab="payment">
                          <td><strong>${esc(b.vendorName)}</strong> <small class="mono">${esc(b.no)}</small></td>
                          <td class="num">${D.paiseToINR(b.netPaise)}</td>
                          <td class="num">${D.paiseToINR(b.paidPaise)}</td>
                          <td class="num"><strong>${D.paiseToINR(b.st.balance)}</strong></td>
                          <td><span class="status-pill ${b.st.className}">${b.st.label}</span></td>
                        </tr>`
        )
        .join("")}
                  </tbody>
                </table>
              </div>
            </div>
            <div class="formula-footnote">
              <span>balance = total − returns − payments</span>
              <strong>${allOut.length} open bills</strong>
            </div>
          </section>

          <!-- Row 2 Right: Counter Navigation & Compliance Shortcuts (Strictly PDF modules) -->
          <section class="card card-sand dash-quick-card" aria-labelledby="dash-quick-h">
            <div class="card-header" style="margin-bottom:8px">
              <div>
                <h2 id="dash-quick-h">Counter Modules</h2>
                <p class="card-subtitle" style="color:var(--ink-2)">Direct keyboard &amp; register access</p>
              </div>
            </div>
            <div class="quick-action-stack">
              <button type="button" class="quick-row-btn" data-nav="sale" data-tab="new"><span>New Sale Bill</span><span>F2</span></button>
              <button type="button" class="quick-row-btn" data-nav="purchase" data-tab="new"><span>Purchase Inward</span><span>F3</span></button>
              <button type="button" class="quick-row-btn" data-nav="patients"><span>Patient Bills (Discharge)</span><span>↗</span></button>
              <button type="button" class="quick-row-btn" data-nav="statutory" data-tab="h1"><span>Schedule H1 &amp; GST</span><span>↗</span></button>
            </div>
          </section>
        </div>
      </div>
    `;
  };

  // ---------- Screen 3: Sale / Sale Return ----------
  const renderSaleScreen = () => {
    const tab = state.screenTabs.sale;
    return `
      <div class="screen-stack">
        <div class="screen-head">
          <div class="screen-title-wrap">
            <h1>Sale &amp; Counter Billing</h1>
            <p>FEFO batch selection · Expired batches blocked · Schedule H/H1/X prescriber check</p>
          </div>
          <div class="tab-bar">
            <button type="button" class="tab-btn ${tab === "new" ? "active" : ""}" data-tab-switch="sale:new">${state.saleDraft.editingId ? "Edit Sale Bill" : "New Sale"}</button>
            <button type="button" class="tab-btn ${tab === "bills" ? "active" : ""}" data-tab-switch="sale:bills">Bills <span class="tab-count">${D.sales.length}</span></button>
            <button type="button" class="tab-btn ${tab === "return" ? "active" : ""}" data-tab-switch="sale:return">Sale Return <span class="tab-count">${D.saleReturns.length}</span></button>
          </div>
        </div>
        ${tab === "new" ? renderSaleNewTab() : tab === "bills" ? renderSaleBillsTab() : renderSaleReturnTab()}
      </div>
    `;
  };

  const renderSaleNewTab = () => {
    const isOwner = state.role === "owner";
    const draft = state.saleDraft;
    const calc = computeSaleDraftTotals(draft);
    const prevBill = D.sales[D.sales.length - 1];
    const activeLine = calc.lines[state.selectedSaleRowIdx] || calc.lines[0];
    const activeProd = activeLine?.prod;
    const activeBatch = activeLine?.batch;
    const activeTotalStock = activeProd ? getProductTotalStock(activeProd.id) : 0;
    const hasScheduledDrug = calc.lines.some((l) => l.prod && ["H", "H1", "X"].includes(l.prod.schedule));
    const hasScheduleX = calc.lines.some((l) => l.prod?.schedule === "X");
    const changeDue = (draft.cashGivenPaise || 0) - calc.finalNet;

    return `
      ${state.heldBills.length > 0
        ? `<div class="inline-alert inline-alert-info">
              <strong>Held Bills (${state.heldBills.length}):</strong>
              ${state.heldBills.map((h, idx) => `<button type="button" class="btn btn-sm btn-ghost-outline" style="margin-left:8px" data-resume-held="${idx}">Resume ${esc(h.customerName)} (${h.lines.length})</button>`).join("")}
            </div>`
        : ""
      }
      ${hasScheduleX
        ? `<div class="inline-alert inline-alert-warning">
              <strong>Schedule X Flagged:</strong> Schedule X needs separate licence, duplicate prescription and records; the software only flags such items. Confirm with the pharmacist.
            </div>`
        : ""
      }
      <section class="card card-compact">
        <div class="form-grid cols-5">
          <div class="field-group">
            <label>Invoice <span class="muted-note">Preview</span></label>
            <input type="text" class="mono" value="${esc(draft.invoicePreview)}" readonly />
          </div>
          <div class="field-group">
            <label for="sale-customer-select">Customer code, name</label>
            <select id="sale-customer-select">
              ${D.customers.map((c) => `<option value="${c.id}" ${draft.customerId === c.id ? "selected" : ""}>${esc(c.code)} = ${esc(c.name)}${c.phone ? " (" + c.phone + ")" : ""}</option>`).join("")}
            </select>
          </div>
          <div class="field-group">
            <label for="sale-date">Date ${!isOwner ? '<span class="muted-note">Today only</span>' : ""}</label>
            <input id="sale-date" type="date" value="${draft.date}" max="${D.TODAY}" ${!isOwner ? `min="${D.TODAY}"` : ""} />
          </div>
          <div class="field-group">
            <label for="sale-type">Type</label>
            <select id="sale-type">
              <option value="Cash" ${draft.type === "Cash" ? "selected" : ""}>Cash</option>
              <option value="Credit" ${draft.type === "Credit" ? "selected" : ""}>Credit</option>
            </select>
          </div>
          <div class="field-group">
            <label>Previous bill no, amount</label>
            <input type="text" class="mono" value="${prevBill ? `${prevBill.no} · ${D.paiseToINR(prevBill.netPaise)}` : "-"}" readonly />
          </div>
        </div>
      </section>

      <div class="counter-layout">
        <div class="card">
          <div class="card-header">
            <div>
              <h3>Sale Items</h3>
              <p class="card-subtitle">F4 Medicine Search · Earliest expiry (FEFO) preselected</p>
            </div>
            <div style="display:flex;gap:8px">
              <button type="button" class="btn btn-ghost-outline btn-sm" id="sale-f4-btn">Search Medicine · F4</button>
              <button type="button" class="btn btn-obsidian btn-sm" id="sale-add-line-btn">+ Add Row</button>
            </div>
          </div>

          <div class="table-scroll">
            <table class="data-table data-table-compact">
              <thead>
                <tr>
                  <th>SNo</th><th style="min-width:190px">Product (with pack)</th><th style="min-width:165px">Batch (FEFO)</th>
                  <th style="width:72px">Qty</th><th style="width:58px" title="Free quantity; confirm meaning with owner">Fr</th>
                  <th>Unit</th><th class="num">Rate</th><th class="num">Amount</th><th></th>
                </tr>
              </thead>
              <tbody>
                ${calc.lines
        .map((l, idx) => {
          const batches = getBatchesForProduct(l.productId);
          return `
                      <tr class="${idx === state.selectedSaleRowIdx ? "row-selected" : ""}" data-select-sale-row="${idx}">
                        <td class="mono">${idx + 1}</td>
                        <td>
                          <select class="table-input" data-sale-prod="${idx}">
                            ${D.products.map((p) => `<option value="${p.id}" ${p.id === l.productId ? "selected" : ""}>${esc(p.name)} (${esc(p.pack)})${p.schedule !== "none" ? " [" + p.schedule + "]" : ""}</option>`).join("")}
                          </select>
                        </td>
                        <td>
                          <select class="table-input mono" data-sale-batch="${idx}">
                            ${batches
              .map((b) => {
                const exp = isExpired(b.expiry);
                const soon = isExpiringSoon(b.expiry);
                return `<option value="${b.id}" ${b.id === l.batchId ? "selected" : ""} ${exp ? "disabled" : ""} style="${exp ? "color:#B91C1C;font-weight:700" : soon ? "color:#B45309" : ""}">
                                  ${esc(b.batchNo)} · ${b.expiry} (${b.qtyUnits})${exp ? " — EXPIRED" : soon ? " — ≤90d" : ""}
                                </option>`;
              })
              .join("")}
                          </select>
                        </td>
                        <td><input type="number" class="table-input num" min="1" max="${l.batch?.qtyUnits || 999}" value="${l.qtyUnits}" data-sale-qty="${idx}" /></td>
                        <td><input type="number" class="table-input num" min="0" value="${l.freeUnits}" data-sale-fr="${idx}" /></td>
                        <td class="mono">${esc(l.prod?.unit || "TAB")}</td>
                        <td class="num mono">${D.paiseToPlain(l.mrp)}</td>
                        <td class="num mono"><strong>${D.paiseToPlain(l.gross)}</strong></td>
                        <td><button type="button" class="btn btn-ghost-outline btn-sm" style="padding:2px 8px" data-remove-sale-row="${idx}" aria-label="Remove row">×</button></td>
                      </tr>`;
        })
        .join("")}
              </tbody>
            </table>
          </div>
        </div>

        <aside class="selected-item-panel" aria-label="Selected Item Details">
          <div class="card-header">
            <div>
              <h3>Selected Item</h3>
              <p class="card-subtitle" style="color:var(--ink-2)">${activeProd ? esc(activeProd.name) : "No row selected"}</p>
            </div>
            <button type="button" class="link-arrow-pill" id="sale-f11-btn">Substitutes · F11</button>
          </div>
          ${activeProd && activeBatch
        ? `<div class="panel-kv-grid">
                  <div class="kv-cell"><span>Stock / CF</span><strong>${D.formatQtyUnits(activeTotalStock, activeProd.unitsPerPack, activeProd.unit)} · CF ${activeProd.unitsPerPack}</strong></div>
                  <div class="kv-cell"><span>Opening Stock</span><strong>${activeBatch.qtyUnits} ${activeProd.unit}</strong></div>
                  <div class="kv-cell">
                    <label for="panel-line-disc" style="font-size:10.5px;color:var(--ink-3);font-weight:600">Disc % · GST %</label>
                    <div style="display:flex;gap:6px;align-items:center;margin-top:2px">
                      <input id="panel-line-disc" type="number" class="table-input" min="0" max="100" step="0.5" value="${activeLine.discPct}" style="width:66px" />
                      <strong class="mono">${activeProd.gstRate}%</strong>
                    </div>
                  </div>
                  ${isOwner
          ? `<div class="kv-cell"><span>Margin (Owner)</span><strong style="color:var(--ok)">${activeLine.taxable > 0 ? (((activeLine.taxable - activeLine.costAmount) / activeLine.taxable) * 100).toFixed(1) + "%" : "-"}</strong></div>`
          : `<div class="kv-cell"><span>Margin</span><strong style="color:var(--ink-3)">Owner Only</strong></div>`
        }
                  <div class="kv-cell"><span>Last Date · MRP</span><strong class="mono">${D.formatDateDisplay(D.TODAY)} · ${D.paiseToINR(activeBatch.mrpPerPackPaise)}</strong></div>
                  <div class="kv-cell"><span>Rack · Expiry</span><strong class="mono" style="${isExpired(activeBatch.expiry) ? "color:var(--bad)" : isExpiringSoon(activeBatch.expiry) ? "color:var(--warn)" : ""}">${esc(activeProd.rack)} · ${activeBatch.expiry}</strong></div>
                  <div class="kv-cell" style="grid-column:span 2"><span>Contents (F11 for Substitutes)</span><strong>${esc(activeProd.content)} ${esc(activeProd.strength)}</strong></div>
                </div>`
        : `<p class="muted-note">Select a line item.</p>`
      }
        </aside>
      </div>

      <section class="card">
        <div class="totals-footer-grid">
          <div class="form-grid cols-2">
            <div class="field-group" style="grid-column:span 2">
              <label for="sale-doctor-select">Prescribed by DR ${hasScheduledDrug ? '<span class="req-star">* Compulsory (Schedule H/H1/X)</span>' : ""}</label>
              <select id="sale-doctor-select">
                <option value="">-- Select Doctor (Optional unless Schedule H/H1/X) --</option>
                ${D.doctors.map((d) => `<option value="${d.id}" ${draft.doctorId === d.id ? "selected" : ""}>${esc(d.name)} (${esc(d.regNo)})</option>`).join("")}
              </select>
            </div>
            <div class="field-group">
              <label for="sale-cust-name">Customer Name ${draft.type === "Credit" ? '<span class="req-star">*</span>' : ""}</label>
              <input id="sale-cust-name" type="text" value="${esc(draft.customerName)}" />
            </div>
            <div class="field-group">
              <label for="sale-cust-phone">Phone ${draft.type === "Credit" ? '<span class="req-star">*</span>' : ""}</label>
              <input id="sale-cust-phone" type="text" value="${esc(draft.customerPhone)}" />
            </div>
            <div class="field-group" style="grid-column:span 2">
              <label for="sale-cust-addr">Address</label>
              <input id="sale-cust-addr" type="text" value="${esc(draft.customerAddress)}" />
            </div>
          </div>

          <div>
            <div class="form-grid cols-3">
              <div class="kv-cell"><span>Total (MRP)</span><strong class="mono">${D.paiseToINR(calc.totalGross)}</strong></div>
              <div class="kv-cell"><span>Tax (CGST+SGST)</span><strong class="mono">${D.paiseToINR(calc.totalGst)}</strong></div>
              <div class="kv-cell"><span>Items</span><strong class="mono">${calc.itemsCount}</strong></div>
              <div class="field-group"><label for="sale-add-amt">Add (₹)</label><input id="sale-add-amt" type="number" step="0.01" value="${(draft.addPaise / 100).toFixed(2)}" /></div>
              <div class="field-group"><label for="sale-less-amt">Less / CD (₹)</label><input id="sale-less-amt" type="number" step="0.01" min="0" value="${(draft.billDiscPaise / 100).toFixed(2)}" /></div>
              <div class="field-group"><label for="sale-cash-pay">Cash to pay</label><input id="sale-cash-pay" type="number" step="1" min="0" value="${draft.cashGivenPaise ? (draft.cashGivenPaise / 100).toFixed(0) : ""}" placeholder="Tendered ₹" /></div>
            </div>
            ${draft.cashGivenPaise > 0
        ? `<div class="muted-note" style="margin-top:6px">Change (not stored): <strong class="mono" style="color:${changeDue >= 0 ? "var(--ok)" : "var(--bad)"}">${D.paiseToINR(changeDue)}</strong></div>`
        : ""
      }
            <div class="net-amount-hero">
              <span>Net Amount ${D.settings.roundSale === "nearest" ? "(Rounded)" : "(Paise exact)"}</span>
              <strong>${D.paiseToINR(calc.finalNet)}</strong>
            </div>
          </div>
        </div>

        <div class="action-bar" style="margin-top:16px">
          <div class="action-cluster">
            <button type="button" class="btn btn-accent" id="sale-save-print-btn">Save &amp; Print · F9</button>
            <button type="button" class="btn btn-obsidian" id="sale-save-btn">Save · Ctrl+S</button>
            <button type="button" class="btn btn-ghost-outline" id="sale-hold-btn">Hold Bill · Alt+P</button>
          </div>
          <div class="action-cluster">
            <button type="button" class="btn btn-ghost-outline btn-sm" id="sale-whatsapp-btn">WhatsApp</button>
            <button type="button" class="btn btn-ghost-outline btn-sm" id="sale-pdf-btn">PDF / Print</button>
          </div>
        </div>
      </section>
    `;
  };

  const renderSaleBillsTab = () => {
    const isOwner = state.role === "owner";
    const q = state.billsSearch.trim().toLowerCase();
    const list = D.sales.filter((s) => {
      if (state.billsFilterDate && s.date !== state.billsFilterDate) return false;
      if (!q) return true;
      return s.no.toLowerCase().includes(q) || s.customerName.toLowerCase().includes(q) || (s.doctorName || "").toLowerCase().includes(q) || (s.customerPhone || "").includes(q);
    });

    return `
      <section class="card">
        <div class="card-header">
          <div><h2>Sale Bills List</h2><p class="card-subtitle">Default today · Search by number, customer, doctor, or phone</p></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <input type="date" id="bills-date-filter" value="${state.billsFilterDate}" style="width:auto" />
            <button type="button" class="btn btn-ghost-outline btn-sm" id="bills-all-dates-btn">All Dates</button>
            <input type="text" id="bills-search-input" class="screen-search-target" value="${esc(state.billsSearch)}" placeholder="Search bill, customer, doctor, phone…" style="width:240px" />
          </div>
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr><th>Bill no</th><th>Date</th><th>Time</th><th>Customer</th><th>Doctor</th><th>Type</th><th class="num">Items</th><th class="num">Discount</th><th class="num">Net</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              ${list.length === 0
        ? `<tr><td colspan="13" style="text-align:center;padding:24px;color:var(--ink-3)">No sale bills match this filter.</td></tr>`
        : list
          .map((s) => {
            const st = D.getBillStatus(s.netPaise, s.returnedPaise, s.paidPaise);
            const canEdit = !s.cancelled && s.returnedPaise === 0 && (isOwner || s.date === D.TODAY);
            return `
                          <tr>
                            <td class="mono"><strong>${esc(s.no)}</strong></td>
                            <td class="mono">${D.formatDateDisplay(s.date)}</td>
                            <td class="mono">${esc(s.time)}</td>
                            <td><strong>${esc(s.customerName)}</strong>${s.customerPhone ? `<br><small class="mono">${esc(s.customerPhone)}</small>` : ""}</td>
                            <td>${esc(s.doctorName || "—")}</td>
                            <td>${esc(s.type)}</td>
                            <td class="num mono">${s.lines.length}</td>
                            <td class="num mono">${D.paiseToINR(s.discountPaise + s.billDiscPaise)}</td>
                            <td class="num mono"><strong>${D.paiseToINR(s.netPaise)}</strong></td>
                            <td class="num mono">${D.paiseToINR(s.paidPaise)}</td>
                            <td class="num mono">${D.paiseToINR(st.balance)}</td>
                            <td>${s.cancelled ? `<span class="status-pill status-cancelled">Cancelled</span>` : `<span class="status-pill ${st.className}">${st.label}</span>`}</td>
                            <td>
                              <div style="display:flex;gap:5px">
                                <button type="button" class="btn btn-ghost-outline btn-sm" data-view-sale="${s.id}">View</button>
                                ${canEdit ? `<button type="button" class="btn btn-ghost-outline btn-sm" data-edit-sale="${s.id}">Edit</button>` : ""}
                                ${isOwner && !s.cancelled ? `<button type="button" class="btn btn-danger-soft btn-sm" data-cancel-sale="${s.id}">Cancel</button>` : ""}
                              </div>
                            </td>
                          </tr>`;
          })
          .join("")
      }
            </tbody>
          </table>
        </div>
      </section>`;
  };

  const renderSaleReturnTab = () => {
    const activeBills = D.sales.filter((s) => !s.cancelled);
    return `
      <div class="two-col-split">
        <section class="card">
          <div class="card-header"><div><h2>New Sale Return</h2><p class="card-subtitle">Stock returns to same batch (expired stays unsaleable)</p></div></div>
          <form id="sale-return-form" class="form-grid" style="gap:12px">
            <div class="field-group">
              <label for="sr-bill-select">Original Sale Bill</label>
              <select id="sr-bill-select">
                ${activeBills.map((b) => `<option value="${b.id}">${esc(b.no)} · ${esc(b.customerName)} (${b.type}) · ${D.paiseToINR(b.netPaise)}</option>`).join("")}
              </select>
            </div>
            <div id="sr-lines-box"></div>
            <button type="submit" class="btn btn-accent">Process Sale Return</button>
          </form>
        </section>
        <section class="card">
          <div class="card-header"><div><h2>Sale Returns</h2><p class="card-subtitle">Cash refunds cash · Credit reduces customer balance</p></div></div>
          <table class="data-table data-table-compact">
            <thead><tr><th>Return No</th><th>Date</th><th>Original Bill</th><th>Party</th><th class="num">Value</th></tr></thead>
            <tbody>
              ${D.saleReturns.map((r) => `<tr><td class="mono"><strong>${esc(r.no)}</strong></td><td class="mono">${D.formatDateDisplay(r.date)}</td><td class="mono">${esc(r.originalNo)} (${esc(r.billType)})</td><td>${esc(r.partyName)}</td><td class="num mono"><strong>${D.paiseToINR(r.totalPaise)}</strong></td></tr>`).join("")}
            </tbody>
          </table>
        </section>
      </div>`;
  };

  // ---------- Screen 4: Purchase / Purchase Return ----------
  const renderPurchaseScreen = () => {
    const tab = state.screenTabs.purchase;
    return `
      <div class="screen-stack">
        <div class="screen-head">
          <div class="screen-title-wrap">
            <h1>Purchase (Stock Inward) &amp; Returns</h1>
            <p>Duplicate supplier bill check · Expired &amp; MRP&lt;Rate blocked · &lt;6m expiry warning · ₹1.00 tolerance</p>
          </div>
          <div class="tab-bar">
            <button type="button" class="tab-btn ${tab === "new" ? "active" : ""}" data-tab-switch="purchase:new">New Purchase</button>
            <button type="button" class="tab-btn ${tab === "list" ? "active" : ""}" data-tab-switch="purchase:list">Purchase List <span class="tab-count">${D.purchases.length}</span></button>
            <button type="button" class="tab-btn ${tab === "return" ? "active" : ""}" data-tab-switch="purchase:return">Purchase Return <span class="tab-count">${D.purchaseReturns.length}</span></button>
          </div>
        </div>
        ${tab === "new" ? renderPurchaseNewTab() : tab === "list" ? renderPurchaseListTab() : renderPurchaseReturnTab()}
      </div>`;
  };

  const renderPurchaseNewTab = () => {
    const draft = state.purchaseDraft;
    const calc = computePurchaseDraftTotals(draft);
    const diffExceeds = draft.printedBillPaise > 0 && Math.abs(calc.diffPaise) > 100;

    return `
      <section class="card card-compact">
        <div class="card-header" style="margin-bottom:10px">
          <div><h3>Purchase Header</h3><p class="card-subtitle">${calc.isIntraState ? "Intra-state (Maharashtra) → CGST + SGST" : "Inter-state vendor → IGST applies"}</p></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-ghost-outline btn-sm" id="load-harkut-btn">Load Harkut Test Bill (I 4707)</button>
            <button type="button" class="btn btn-ghost-outline btn-sm" id="quick-add-vendor-btn">+ New Vendor</button>
            <button type="button" class="btn btn-ghost-outline btn-sm" id="quick-add-product-btn">+ New Product</button>
          </div>
        </div>
        <div class="form-grid cols-6">
          <div class="field-group"><label>No (Our Serial)</label><input type="text" class="mono" value="${esc(draft.noPreview)}" readonly /></div>
          <div class="field-group" style="grid-column:span 2">
            <label for="pur-vendor-select">Vendor code, name</label>
            <select id="pur-vendor-select">${D.vendors.map((v) => `<option value="${v.id}" ${v.id === draft.vendorId ? "selected" : ""}>${esc(v.name)} (${esc(v.state)})</option>`).join("")}</select>
          </div>
          <div class="field-group"><label for="pur-entry-date">Date (Entry)</label><input id="pur-entry-date" type="date" value="${draft.date}" max="${D.TODAY}" /></div>
          <div class="field-group"><label for="pur-type">Type</label><select id="pur-type"><option value="Credit" ${draft.type === "Credit" ? "selected" : ""}>Credit</option><option value="Cash" ${draft.type === "Cash" ? "selected" : ""}>Cash</option></select></div>
          <div class="field-group"><label for="pur-bill-no">Bill No <span class="req-star">*</span></label><input id="pur-bill-no" type="text" value="${esc(draft.supplierBillNo)}" placeholder="Supplier bill no" /></div>
          <div class="field-group"><label for="pur-bill-date">Bill date</label><input id="pur-bill-date" type="date" value="${draft.supplierBillDate}" max="${D.TODAY}" /></div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div><h3>Purchase Item Rows (In Packs)</h3><p class="card-subtitle">Rate is before GST · Free packs add no value</p></div>
          <button type="button" class="btn btn-obsidian btn-sm" id="pur-add-row-btn">+ Add Item</button>
        </div>
        <div class="table-scroll">
          <table class="data-table data-table-compact">
            <thead>
              <tr><th>SNo</th><th style="min-width:180px">Product</th><th>Pkg</th><th>MFG</th><th style="width:90px">Batch *</th><th style="width:90px">HSN</th><th style="width:72px">Exp</th><th style="width:58px">Disc%</th><th style="width:58px">Qty</th><th style="width:58px">Free</th><th>Unit</th><th style="width:80px">MRP</th><th style="width:80px">Rate</th><th style="width:60px">GST%</th><th class="num">Amount</th><th></th></tr>
            </thead>
            <tbody>
              ${calc.lines
        .map((l, idx) => {
          const expDays = D.daysUntilExpiry(l.exp);
          return `<tr>
                    <td class="mono">${idx + 1}</td>
                    <td><select class="table-input" data-pur-prod="${idx}">${D.products.map((p) => `<option value="${p.id}" ${p.id === l.productId ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></td>
                    <td>${esc(l.prod?.pack || "")}</td>
                    <td>${esc(l.prod?.manufacturer || "")}</td>
                    <td><input type="text" class="table-input mono" value="${esc(l.batchNo)}" data-pur-batch="${idx}" /></td>
                    <td><input type="text" class="table-input mono" value="${esc(l.hsn)}" data-pur-hsn="${idx}" /></td>
                    <td><input type="text" class="table-input mono" value="${esc(l.exp)}" data-pur-exp="${idx}" style="${expDays < 0 ? "border-color:var(--bad);color:var(--bad)" : expDays < 183 ? "border-color:var(--warn)" : ""}" /></td>
                    <td><input type="number" class="table-input num" min="0" value="${l.discPct}" data-pur-disc="${idx}" /></td>
                    <td><input type="number" class="table-input num" min="1" value="${l.qtyPacks}" data-pur-qty="${idx}" /></td>
                    <td><input type="number" class="table-input num" min="0" value="${l.freePacks}" data-pur-free="${idx}" /></td>
                    <td class="mono">${esc(l.prod?.unit || "")}</td>
                    <td><input type="number" step="0.01" class="table-input num" value="${(l.mrp / 100).toFixed(2)}" data-pur-mrp="${idx}" style="${l.mrp < l.rate ? "border-color:var(--bad)" : ""}" /></td>
                    <td><input type="number" step="0.01" class="table-input num" value="${(l.rate / 100).toFixed(2)}" data-pur-rate="${idx}" /></td>
                    <td><input type="number" step="1" class="table-input num" value="${l.gstRate}" data-pur-gst="${idx}" /></td>
                    <td class="num mono"><strong>${D.paiseToPlain(l.taxable)}</strong></td>
                    <td><button type="button" class="btn btn-ghost-outline btn-sm" style="padding:2px 8px" data-remove-pur-row="${idx}">×</button></td>
                  </tr>`;
        })
        .join("")}
            </tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <div class="totals-footer-grid">
          <div style="display:flex;flex-direction:column;gap:12px">
            <div class="form-grid cols-4">
              <div class="field-group"><label>Add: Debit Note</label><input type="number" step="0.01" id="pur-add-dn" value="${(draft.addDebitNotePaise / 100).toFixed(2)}" /></div>
              <div class="field-group"><label>${calc.isIntraState ? "CGST" : "IGST"}</label><input type="text" class="mono" value="${D.paiseToPlain(calc.isIntraState ? calc.cgst : calc.igst)}" readonly /></div>
              <div class="field-group"><label>${calc.isIntraState ? "SGST" : "SGST (N/A)"}</label><input type="text" class="mono" value="${D.paiseToPlain(calc.sgst)}" readonly /></div>
              <div class="field-group"><label>Add: Rounding</label><input type="number" step="0.01" id="pur-add-round" value="${(draft.addRoundingPaise / 100).toFixed(2)}" /></div>
              <div class="field-group"><label>Less: Credit Note</label><input type="number" step="0.01" id="pur-less-cn" value="${(draft.lessCreditNotePaise / 100).toFixed(2)}" /></div>
              <div class="field-group"><label>Less: Discount</label><input type="number" step="0.01" id="pur-less-disc" value="${(draft.lessDiscountPaise / 100).toFixed(2)}" /></div>
              <div class="field-group"><label>Less: Other</label><input type="number" step="0.01" id="pur-less-other" value="${(draft.lessOtherPaise / 100).toFixed(2)}" /></div>
              <div class="field-group"><label>Less: Rounding</label><input type="number" step="0.01" id="pur-less-round" value="${(draft.lessRoundingPaise / 100).toFixed(2)}" /></div>
            </div>
            <div class="table-scroll">
              <table class="data-table data-table-compact">
                <thead><tr><th>DN No</th><th>Date</th><th class="num">Amount</th><th class="num">Adj 1</th><th class="num">Adj 2</th><th class="num">Adj 3</th><th class="num">Adj 4</th><th class="num">DN Amt</th><th class="num">Diff</th></tr></thead>
                <tbody>
                  ${draft.dnAdjustments.map((d) => `<tr><td><input type="text" class="table-input" placeholder="DN-" value="${esc(d.dnNo)}" /></td><td><input type="text" class="table-input" placeholder="DD-MM-YYYY" value="${esc(d.date)}" /></td><td class="num mono">0.00</td><td class="num mono">0.00</td><td class="num mono">0.00</td><td class="num mono">0.00</td><td class="num mono">0.00</td><td class="num mono">0.00</td><td class="num mono">0.00</td></tr>`).join("")}
                </tbody>
              </table>
            </div>
            <div class="field-group"><label for="pur-note">Note</label><input id="pur-note" type="text" value="${esc(draft.note)}" placeholder="Remarks" /></div>
          </div>

          <div>
            <div class="form-grid cols-2">
              <div class="kv-cell"><span>C/F Amount (Taxable)</span><strong class="mono">${D.paiseToINR(calc.taxableSum)}</strong></div>
              <div class="kv-cell"><span>Add (GST + Adj)</span><strong class="mono">${D.paiseToINR(calc.addTotal)}</strong></div>
              <div class="kv-cell"><span>Less (Disc / CN)</span><strong class="mono">${D.paiseToINR(calc.lessTotal)}</strong></div>
              <div class="field-group"><label for="pur-printed-amt">Printed bill amount (₹)</label><input id="pur-printed-amt" type="number" step="0.01" value="${draft.printedBillPaise ? (draft.printedBillPaise / 100).toFixed(2) : ""}" /></div>
            </div>
            ${diffExceeds ? `<div class="inline-alert inline-alert-danger" style="margin-top:8px">Difference (${D.paiseToINR(calc.diffPaise)}) exceeds ₹1.00 — save blocked.</div>` : ""}
            <div class="net-amount-hero"><span>Net Amount</span><strong>${D.paiseToINR(calc.netAmount)}</strong></div>
            <div class="action-bar" style="margin-top:12px">
              <span class="muted-note">Updates batches in packs × unitsPerPack</span>
              <button type="button" class="btn btn-accent" id="pur-save-btn">Save Purchase · Ctrl+S</button>
            </div>
          </div>
        </div>
      </section>`;
  };

  const renderPurchaseListTab = () => {
    const isOwner = state.role === "owner";
    return `
      <section class="card">
        <div class="card-header"><div><h2>Purchase List</h2></div></div>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>No</th><th>Date</th><th>Vendor</th><th>Bill No</th><th>Bill date</th><th>Type</th><th class="num">Items</th><th class="num">Net</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${D.purchases
        .map((p) => {
          const st = D.getBillStatus(p.netPaise, p.returnedPaise, p.paidPaise);
          return `<tr>
                    <td class="mono"><strong>${esc(p.no)}</strong></td><td class="mono">${D.formatDateDisplay(p.date)}</td>
                    <td><strong>${esc(p.vendorName)}</strong></td><td class="mono">${esc(p.supplierBillNo)}</td>
                    <td class="mono">${D.formatDateDisplay(p.supplierBillDate)}</td><td>${esc(p.type)}</td>
                    <td class="num mono">${p.lines.length}</td><td class="num mono"><strong>${D.paiseToINR(p.netPaise)}</strong></td>
                    <td class="num mono">${D.paiseToINR(p.paidPaise)}</td><td class="num mono">${D.paiseToINR(st.balance)}</td>
                    <td><span class="status-pill ${st.className}">${st.label}</span></td>
                    <td><div style="display:flex;gap:5px"><button type="button" class="btn btn-ghost-outline btn-sm" data-view-pur="${p.id}">View</button>${isOwner && !p.cancelled ? `<button type="button" class="btn btn-danger-soft btn-sm" data-cancel-pur="${p.id}">Cancel</button>` : ""}</div></td>
                  </tr>`;
        })
        .join("")}
            </tbody>
          </table>
        </div>
      </section>`;
  };

  const renderPurchaseReturnTab = () => `
    <div class="two-col-split">
      <section class="card">
        <div class="card-header"><div><h2>New Purchase Return (Debit Note)</h2><p class="card-subtitle">Expired / damaged allowed · Reduces stock &amp; vendor payable</p></div></div>
        <form id="pur-return-form" class="form-grid" style="gap:12px">
          <div class="field-group"><label for="pr-vendor">Vendor</label><select id="pr-vendor">${D.vendors.map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join("")}</select></div>
          <div class="field-group">
            <label for="pr-batch">Batch</label>
            <select id="pr-batch">${D.batches.filter((b) => b.qtyUnits > 0).map((b) => { const p = getProductById(b.productId); return `<option value="${b.id}">${esc(p?.name)} · ${esc(b.batchNo)} · Exp ${b.expiry} (${b.qtyUnits})${isExpired(b.expiry) ? " [EXPIRED]" : ""}</option>`; }).join("")}</select>
          </div>
          <div class="field-group"><label for="pr-qty">Return Qty (Base Units)</label><input id="pr-qty" type="number" min="1" value="5" required /></div>
          <button type="submit" class="btn btn-accent">Create Debit Note</button>
        </form>
      </section>
      <section class="card">
        <div class="card-header"><div><h2>Purchase Returns</h2></div></div>
        <table class="data-table data-table-compact">
          <thead><tr><th>Return No</th><th>Date</th><th>Vendor</th><th>Batch</th><th class="num">Qty</th><th class="num">Debit Note</th></tr></thead>
          <tbody>
            ${D.purchaseReturns.length === 0 ? `<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--ink-3)">No purchase returns recorded yet.</td></tr>` : D.purchaseReturns.map((pr) => `<tr><td class="mono"><strong>${esc(pr.no)}</strong></td><td class="mono">${D.formatDateDisplay(pr.date)}</td><td>${esc(pr.vendorName)}</td><td class="mono">${esc(pr.batchNo)}</td><td class="num mono">${pr.qtyUnits}</td><td class="num mono"><strong>${D.paiseToINR(pr.totalPaise)}</strong></td></tr>`).join("")}
          </tbody>
        </table>
      </section>
    </div>`;

  // ---------- Screen 5: Daily Cash & Daily Page ----------
  const renderDailyScreen = () => {
    const tab = state.screenTabs.daily;
    return `
      <div class="screen-stack">
        <div class="screen-head">
          <div class="screen-title-wrap">
            <h1>Daily Cash &amp; Daily Page</h1>
            <p>Two-column cash book (carries forward automatically) + day-book transaction register</p>
          </div>
          <div class="tab-bar">
            <button type="button" class="tab-btn ${tab === "cash" ? "active" : ""}" data-tab-switch="daily:cash">Daily Cash</button>
            <button type="button" class="tab-btn ${tab === "page" ? "active" : ""}" data-tab-switch="daily:page">Daily Page</button>
          </div>
        </div>
        ${tab === "cash" ? renderDailyCashTab() : renderDailyPageTab()}
      </div>`;
  };

  const renderDailyCashTab = () => {
    const isOwner = state.role === "owner";
    const info = computeDailyCashForDate(state.dailyCashDate);
    const diffLabel = info.diffPaise === 0 ? "Exact Match" : info.diffPaise > 0 ? `Excess ${D.paiseToINR(info.diffPaise)}` : `Shortage ${D.paiseToINR(Math.abs(info.diffPaise))}`;
    return `
      <section class="card card-compact">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:10px"><label for="daily-cash-date" style="font-weight:600">Date:</label><input id="daily-cash-date" type="date" value="${state.dailyCashDate}" max="${D.TODAY}" style="width:auto" /></div>
          <span class="muted-note">Only first day's opening balance is typed by Owner; edits to old bills carry forward.</span>
        </div>
      </section>
      <div class="two-col-split">
        <section class="card">
          <div class="card-header"><div><h2>Money Received (Left)</h2></div></div>
          <table class="data-table"><tbody>
            <tr><td>Opening Balance (prev. day closing)</td><td class="num mono"><strong>${D.paiseToINR(info.openingPaise)}</strong></td></tr>
            <tr><td>Cash Sales</td><td class="num mono">${D.paiseToINR(info.cashSales)}</td></tr>
            <tr><td>Cash Receipts</td><td class="num mono">${D.paiseToINR(info.cashReceipts)}</td></tr>
            <tr><td>Other Cash In</td><td class="num mono">${D.paiseToINR(info.otherCashIn)}</td></tr>
            <tr style="background:var(--bg-subtle)"><td><strong>Total Received</strong></td><td class="num mono"><strong>${D.paiseToINR(info.totalIn)}</strong></td></tr>
          </tbody></table>
        </section>
        <section class="card">
          <div class="card-header"><div><h2>Money Paid (Right)</h2></div></div>
          <table class="data-table"><tbody>
            <tr><td>Cash Purchases</td><td class="num mono">${D.paiseToINR(info.cashPurchases)}</td></tr>
            <tr><td>Vendor Payments</td><td class="num mono">${D.paiseToINR(info.vendorPayments)}</td></tr>
            <tr><td>Expenses</td><td class="num mono">${D.paiseToINR(info.expenses)}</td></tr>
            <tr><td>Cash Refunds</td><td class="num mono">${D.paiseToINR(info.cashRefunds)}</td></tr>
            <tr style="background:var(--bg-subtle)"><td><strong>Total Paid</strong></td><td class="num mono"><strong>${D.paiseToINR(info.totalOut)}</strong></td></tr>
          </tbody></table>
        </section>
      </div>
      <section class="card card-obsidian">
        <div class="form-grid cols-4" style="align-items:end">
          <div><span style="font-size:11px;opacity:0.65;text-transform:uppercase">Closing Balance</span><strong class="mono" style="display:block;font-size:22px">${D.paiseToINR(info.closingPaise)}</strong></div>
          <div class="field-group"><label for="counted-cash-input" style="color:rgba(255,255,255,0.75)">Counted Cash (₹)</label><input id="counted-cash-input" type="number" step="0.01" value="${(info.countedPaise / 100).toFixed(2)}" /></div>
          <div><span style="font-size:11px;opacity:0.65;text-transform:uppercase">Shortage / Excess</span><strong class="mono" style="display:block;font-size:18px;color:${info.diffPaise === 0 ? "#4ADE80" : "#FCA5A5"}">${diffLabel}</strong></div>
          <div style="display:flex;gap:8px"><button type="button" class="btn btn-accent" id="save-counted-cash-btn">Save Counted Cash</button>${isOwner ? `<button type="button" class="btn btn-sm" style="background:rgba(255,255,255,0.14);color:#fff" data-nav="masters" data-tab="settings">First Opening</button>` : ""}</div>
        </div>
      </section>`;
  };

  const renderDailyPageTab = () => {
    const inRange = (d) => (!state.dailyPageFrom || d >= state.dailyPageFrom) && (!state.dailyPageTo || d <= state.dailyPageTo);
    const rows = [];
    D.sales.filter((s) => !s.cancelled && inRange(s.date)).forEach((s) => rows.push({ time: `${D.formatDateDisplay(s.date)} ${s.time}`, number: s.no, party: s.customerName, type: `Sale (${s.type})`, items: s.lines.length, qty: s.lines.reduce((a, b) => a + b.qtyUnits, 0), gross: s.grossPaise, disc: s.discountPaise + s.billDiscPaise, gst: s.gstPaise, net: s.netPaise, kind: "sale", refId: s.id }));
    D.purchases.filter((p) => !p.cancelled && inRange(p.date)).forEach((p) => rows.push({ time: `${D.formatDateDisplay(p.date)} —`, number: p.no, party: p.vendorName, type: `Purchase (${p.type})`, items: p.lines.length, qty: p.lines.reduce((a, b) => a + b.qtyPacks, 0), gross: p.taxablePaise, disc: 0, gst: p.cgstPaise + p.sgstPaise + p.igstPaise, net: p.netPaise, kind: "purchase", refId: p.id }));
    D.saleReturns.filter((r) => inRange(r.date)).forEach((r) => rows.push({ time: `${D.formatDateDisplay(r.date)} —`, number: r.no, party: r.partyName, type: `Sale Return (${r.billType})`, items: r.lines.length, qty: r.lines.reduce((a, b) => a + b.qtyUnits, 0), gross: r.totalPaise, disc: 0, gst: 0, net: r.totalPaise, kind: "return", refId: r.id }));
    D.moneyEntries.filter((m) => inRange(m.date) && (m.kind === "receipt" || m.kind === "payment")).forEach((m) => rows.push({ time: `${D.formatDateDisplay(m.date)} —`, number: m.id.toUpperCase(), party: m.partyName, type: m.kind === "receipt" ? "Receipt" : "Payment", items: 0, qty: 0, gross: m.amountPaise, disc: 0, gst: 0, net: m.amountPaise, kind: "money", refId: m.id }));
    const salesRows = rows.filter((r) => r.kind === "sale"), purRows = rows.filter((r) => r.kind === "purchase"), retRows = rows.filter((r) => r.kind === "return");

    return `
      <section class="card card-compact">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:8px"><label>From:</label><input type="date" id="dp-from" value="${state.dailyPageFrom}" style="width:auto" /><label>To:</label><input type="date" id="dp-to" value="${state.dailyPageTo}" style="width:auto" /></div>
          <div style="display:flex;gap:8px"><button type="button" class="btn btn-ghost-outline btn-sm" id="dp-print-btn">Print</button><button type="button" class="btn btn-obsidian btn-sm" id="dp-export-btn">Excel Export</button></div>
        </div>
      </section>
      <div class="form-grid cols-6">
        <div class="kv-cell"><span>Bills</span><strong class="mono">${rows.length}</strong></div>
        <div class="kv-cell"><span>Products Sold</span><strong class="mono">${salesRows.reduce((a, b) => a + b.items, 0)}</strong></div>
        <div class="kv-cell"><span>Quantity</span><strong class="mono">${salesRows.reduce((a, b) => a + b.qty, 0)}</strong></div>
        <div class="kv-cell"><span>Sales</span><strong class="mono">${D.paiseToINR(salesRows.reduce((a, b) => a + b.net, 0))}</strong></div>
        <div class="kv-cell"><span>Discount Given</span><strong class="mono">${D.paiseToINR(salesRows.reduce((a, b) => a + b.disc, 0))}</strong></div>
        <div class="kv-cell"><span>Purchases / Returns</span><strong class="mono">${D.paiseToINR(purRows.reduce((a, b) => a + b.net, 0))} / ${D.paiseToINR(retRows.reduce((a, b) => a + b.net, 0))}</strong></div>
      </div>
      <section class="card">
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>Time</th><th>Number</th><th>Party</th><th>Type</th><th class="num">Items</th><th class="num">Qty</th><th class="num">Gross</th><th class="num">Discount</th><th class="num">GST</th><th class="num">Net</th></tr></thead>
            <tbody>
              ${rows.map((r) => `<tr class="clickable" data-open-dp="${r.kind}:${r.refId}"><td class="mono">${esc(r.time)}</td><td class="mono"><strong>${esc(r.number)}</strong></td><td>${esc(r.party)}</td><td>${esc(r.type)}</td><td class="num mono">${r.items}</td><td class="num mono">${r.qty}</td><td class="num mono">${D.paiseToINR(r.gross)}</td><td class="num mono">${D.paiseToINR(r.disc)}</td><td class="num mono">${D.paiseToINR(r.gst)}</td><td class="num mono"><strong>${D.paiseToINR(r.net)}</strong></td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      </section>`;
  };

  // ---------- Screen 6: Receipts / Payments ----------
  const renderPaymentsScreen = () => {
    const tab = state.screenTabs.payments;
    const custOut = D.sales.filter((s) => !s.cancelled).map((s) => ({ ...s, st: D.getBillStatus(s.netPaise, s.returnedPaise, s.paidPaise) })).filter((s) => s.st.balance > 0);
    const vendOut = D.purchases.filter((p) => !p.cancelled).map((p) => ({ ...p, st: D.getBillStatus(p.netPaise, p.returnedPaise, p.paidPaise) })).filter((p) => p.st.balance > 0);
    const calcAge = (iso) => {
      const [y, m, d] = D.TODAY.split("-").map(Number);
      const [y2, m2, d2] = iso.split("-").map(Number);
      return Math.max(0, Math.round((new Date(y, m - 1, d) - new Date(y2, m2 - 1, d2)) / 86400000));
    };
    return `
      <div class="screen-stack">
        <div class="screen-head">
          <div class="screen-title-wrap"><h1>Receipts, Vendor Payments &amp; Outstanding</h1><p>Applied to oldest unpaid bills first · Extra stays as advance</p></div>
          <div class="tab-bar">
            <button type="button" class="tab-btn ${tab === "receipt" ? "active" : ""}" data-tab-switch="payments:receipt">Customer Receipt</button>
            <button type="button" class="tab-btn ${tab === "payment" ? "active" : ""}" data-tab-switch="payments:payment">Vendor Payment</button>
            <button type="button" class="tab-btn ${tab === "outstanding" ? "active" : ""}" data-tab-switch="payments:outstanding">Outstanding Lists</button>
            <button type="button" class="tab-btn ${tab === "expense" ? "active" : ""}" data-tab-switch="payments:expense">Cash Expense / Cash-In</button>
          </div>
        </div>
        ${tab === "receipt" || tab === "payment"
        ? `<div class="two-col-split">
                <section class="card">
                  <div class="card-header"><div><h2>${tab === "receipt" ? "Receive from Customer" : "Pay to Vendor"}</h2></div></div>
                  <form id="money-entry-form" data-kind="${tab}" class="form-grid" style="gap:12px">
                    <div class="field-group"><label for="me-date">Date</label><input id="me-date" type="date" value="${D.TODAY}" max="${D.TODAY}" required /></div>
                    <div class="field-group"><label for="me-party">${tab === "receipt" ? "Customer" : "Vendor"}</label><select id="me-party">${(tab === "receipt" ? D.customers.filter((c) => c.id !== "c_cash") : D.vendors).map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></div>
                    <div class="field-group"><label for="me-amount">Amount (₹)</label><input id="me-amount" type="number" step="0.01" min="1" value="100.00" required /></div>
                    <div class="field-group"><label for="me-note">Note</label><input id="me-note" type="text" placeholder="Reference" /></div>
                    <button type="submit" class="btn btn-accent">${tab === "receipt" ? "Save Receipt" : "Save Vendor Payment"}</button>
                  </form>
                </section>
                <section class="card">
                  <div class="card-header"><div><h2>Recent ${tab === "receipt" ? "Receipts" : "Payments"}</h2></div></div>
                  <table class="data-table data-table-compact">
                    <thead><tr><th>Date</th><th>Party</th><th>Note</th><th class="num">Amount</th></tr></thead>
                    <tbody>${D.moneyEntries.filter((m) => m.kind === tab).map((m) => `<tr><td class="mono">${D.formatDateDisplay(m.date)}</td><td><strong>${esc(m.partyName)}</strong></td><td>${esc(m.note)}</td><td class="num mono"><strong>${D.paiseToINR(m.amountPaise)}</strong></td></tr>`).join("")}</tbody>
                  </table>
                </section>
              </div>`
        : tab === "outstanding"
          ? `<div class="two-col-split">
                  <section class="card"><div class="card-header"><div><h2>Customer Outstanding</h2></div></div><table class="data-table data-table-compact"><thead><tr><th>Customer</th><th>Bill</th><th>Date</th><th class="num">Age</th><th class="num">Balance</th><th>Status</th></tr></thead><tbody>${custOut.map((b) => `<tr><td><strong>${esc(b.customerName)}</strong><br><small class="mono">${esc(b.customerPhone)}</small></td><td class="mono">${esc(b.no)}</td><td class="mono">${D.formatDateDisplay(b.date)}</td><td class="num mono">${calcAge(b.date)}d</td><td class="num mono"><strong>${D.paiseToINR(b.st.balance)}</strong></td><td><span class="status-pill ${b.st.className}">${b.st.label}</span></td></tr>`).join("")}</tbody></table></section>
                  <section class="card"><div class="card-header"><div><h2>Vendor Outstanding</h2></div></div><table class="data-table data-table-compact"><thead><tr><th>Vendor</th><th>No</th><th>Bill Date</th><th class="num">Age</th><th class="num">Balance</th><th>Status</th></tr></thead><tbody>${vendOut.map((b) => `<tr><td><strong>${esc(b.vendorName)}</strong></td><td class="mono">${esc(b.no)}</td><td class="mono">${D.formatDateDisplay(b.supplierBillDate)}</td><td class="num mono">${calcAge(b.supplierBillDate)}d</td><td class="num mono"><strong>${D.paiseToINR(b.st.balance)}</strong></td><td><span class="status-pill ${b.st.className}">${b.st.label}</span></td></tr>`).join("")}</tbody></table></section>
                </div>`
          : `<div class="two-col-split">
                  <section class="card">
                    <div class="card-header"><div><h2>Cash Expense / Other Cash-In</h2></div></div>
                    <form id="expense-form" class="form-grid" style="gap:12px">
                      <div class="field-group"><label for="ex-kind">Type</label><select id="ex-kind"><option value="expense">Cash Expense</option><option value="cashIn">Other Cash-In</option></select></div>
                      <div class="field-group"><label for="ex-date">Date</label><input id="ex-date" type="date" value="${D.TODAY}" max="${D.TODAY}" required /></div>
                      <div class="field-group"><label for="ex-head">Head</label><input id="ex-head" type="text" required /></div>
                      <div class="field-group"><label for="ex-amount">Amount (₹)</label><input id="ex-amount" type="number" step="0.01" min="1" value="150.00" required /></div>
                      <div class="field-group"><label for="ex-note">Note</label><input id="ex-note" type="text" /></div>
                      <button type="submit" class="btn btn-accent">Save Cash Entry</button>
                    </form>
                  </section>
                  <section class="card">
                    <div class="card-header"><div><h2>Cash Log</h2></div></div>
                    <table class="data-table data-table-compact"><thead><tr><th>Date</th><th>Kind</th><th>Head</th><th>Note</th><th class="num">Amount</th></tr></thead><tbody>${D.moneyEntries.filter((m) => m.kind === "expense" || m.kind === "cashIn").map((m) => `<tr><td class="mono">${D.formatDateDisplay(m.date)}</td><td><span class="status-pill ${m.kind === "cashIn" ? "status-paid" : "status-part"}">${m.kind === "cashIn" ? "Cash In" : "Expense"}</span></td><td><strong>${esc(m.partyName)}</strong></td><td>${esc(m.note)}</td><td class="num mono">${D.paiseToINR(m.amountPaise)}</td></tr>`).join("")}</tbody></table>
                  </section>
                </div>`
      }
      </div>`;
  };

  // ---------- Screen 7: Product Ledger / Batchwise ----------
  const renderLedgerScreen = () => {
    const prod = getProductById(state.ledgerProductId) || D.products[0];
    const prodBatches = getBatchesForProduct(prod.id);
    const isBatchwise = state.screenTabs.ledger === "batchwise";
    const moves = D.stockMovements.filter((m) => m.productId === prod.id && (!state.ledgerBatchId || m.batchId === state.ledgerBatchId) && (!state.ledgerFrom || m.date >= state.ledgerFrom) && (!state.ledgerTo || m.date <= state.ledgerTo));
    let running = 0;
    const rows = moves.map((m) => { running += m.inUnits - m.outUnits; return { ...m, bal: running }; });
    return `
      <div class="screen-stack">
        <div class="screen-head">
          <div class="screen-title-wrap"><h1>Product Ledger &amp; Batchwise</h1><p>Source: stockMovements · Includes DM ref (from MediSys; optional free text)</p></div>
          <div class="tab-bar">
            <button type="button" class="tab-btn ${!isBatchwise ? "active" : ""}" data-tab-switch="ledger:product">Product Ledger</button>
            <button type="button" class="tab-btn ${isBatchwise ? "active" : ""}" data-tab-switch="ledger:batchwise">Batchwise Ledger</button>
          </div>
        </div>
        <section class="card card-compact">
          <div class="form-grid cols-5" style="align-items:end">
            <div class="field-group" style="grid-column:span 2"><label for="ledger-prod-select">Product</label><select id="ledger-prod-select">${D.products.map((p) => `<option value="${p.id}" ${p.id === prod.id ? "selected" : ""}>${esc(p.name)} · ${esc(p.pack)}</option>`).join("")}</select></div>
            <div class="field-group"><label for="ledger-batch-select">Batch (Blank = All)</label><select id="ledger-batch-select"><option value="">All Batches</option>${prodBatches.map((b) => `<option value="${b.id}" ${b.id === state.ledgerBatchId ? "selected" : ""}>${esc(b.batchNo)} (${b.expiry})</option>`).join("")}</select></div>
            <div class="field-group"><label for="ledger-from">From</label><input id="ledger-from" type="date" value="${state.ledgerFrom}" /></div>
            <div class="field-group"><label for="ledger-to">To</label><input id="ledger-to" type="date" value="${state.ledgerTo}" /></div>
          </div>
        </section>
        <div class="form-grid cols-4">
          <div class="kv-cell"><span>Opening Balance</span><strong class="mono">0 ${prod.unit}</strong></div>
          <div class="kv-cell"><span>Total Inward</span><strong class="mono" style="color:var(--ok)">+${moves.reduce((a, b) => a + b.inUnits, 0)} ${prod.unit}</strong></div>
          <div class="kv-cell"><span>Total Outward</span><strong class="mono" style="color:var(--bad)">-${moves.reduce((a, b) => a + b.outUnits, 0)} ${prod.unit}</strong></div>
          <div class="kv-cell"><span>Closing Balance</span><strong class="mono">${running} ${prod.unit}</strong></div>
        </div>
        <section class="card">
          <div class="card-header"><div><h2>Ledger — ${esc(prod.name)}</h2></div><div style="display:flex;gap:8px"><button type="button" class="btn btn-ghost-outline btn-sm" onclick="window.print()">Print</button><button type="button" class="btn btn-ghost-outline btn-sm" data-export-ledger>PDF / Excel</button></div></div>
          <div class="table-scroll">
            <table class="data-table">
              <thead><tr><th>Date</th><th>Doc no</th><th>Type</th><th>Party</th><th>Batch</th><th>DM ref</th><th class="num">Inward</th><th class="num">Outward</th><th class="num">Amount</th><th class="num">Balance</th></tr></thead>
              <tbody>
                ${rows.length === 0 ? `<tr><td colspan="10" style="text-align:center;padding:20px;color:var(--ink-3)">No movements in range.</td></tr>` : rows.map((r) => `<tr><td class="mono">${D.formatDateDisplay(r.date)}</td><td class="mono"><strong>${esc(r.refNo)}</strong></td><td>${esc(r.type)}</td><td>${esc(r.partyName)}</td><td class="mono">${esc(r.batchNo)}</td><td class="mono">${esc(r.dmRef || "—")}</td><td class="num mono">${r.inUnits ? `${r.inUnits} ${prod.unit}` : "—"}</td><td class="num mono">${r.outUnits ? `${r.outUnits} ${prod.unit}` : "—"}</td><td class="num mono">${D.paiseToINR(r.amountPaise)}</td><td class="num mono"><strong>${r.bal} ${prod.unit}</strong></td></tr>`).join("")}
              </tbody>
            </table>
          </div>
        </section>
      </div>`;
  };

  // ---------- Screen 8: Patient Bills ----------
  const renderPatientBillsScreen = () => {
    const isOwner = state.role === "owner";
    const groupedPatients = D.customers.filter((c) => c.id !== "c_cash");
    const activePatient = groupedPatients.find((c) => c.id === state.selectedPatientId) || groupedPatients[0];
    const patientBills = D.sales.filter((s) => !s.cancelled && s.customerId === activePatient.id);
    const activeBill = patientBills.find((b) => b.id === state.selectedPatientBillId) || patientBills[0];
    const totalBills = patientBills.reduce((a, b) => a + b.netPaise, 0);
    const totalReturns = patientBills.reduce((a, b) => a + (b.returnedPaise || 0), 0);
    const dischargeTotal = totalBills - totalReturns;
    const totalPaid = patientBills.reduce((a, b) => a + b.paidPaise, 0);
    const balanceDue = Math.max(0, dischargeTotal - totalPaid);
    const grossProfit = patientBills.reduce((a, b) => a + (b.taxablePaise - b.costPaise), 0);

    return `
      <div class="screen-stack">
        <div class="screen-head">
          <div class="screen-title-wrap"><h1>Patient Bills &amp; Discharge Total</h1><p>Grouped by Patient ID (phone &amp; address tell duplicate names like AARADHYA apart)</p></div>
          <div style="display:flex;gap:8px"><button type="button" class="btn btn-ghost-outline btn-sm" data-print-patient="single">Print Single Bill</button><button type="button" class="btn btn-ghost-outline btn-sm" data-print-patient="all">Print All Bills</button><button type="button" class="btn btn-obsidian btn-sm" data-print-patient="summary">Print Summary</button></div>
        </div>
        <div class="patient-bills-split">
          <section class="card card-compact">
            <div class="card-header"><div><h3>Patients (By ID)</h3></div></div>
            <div class="patient-card-list">
              ${groupedPatients
        .map((p) => {
          const bills = D.sales.filter((s) => !s.cancelled && s.customerId === p.id);
          const sum = bills.reduce((a, b) => a + b.netPaise - b.returnedPaise, 0);
          return `<button type="button" class="patient-item-btn ${p.id === activePatient.id ? "active" : ""}" data-pick-patient="${p.id}">
                    <div style="display:flex;justify-content:space-between"><strong>${esc(p.name)}</strong><span class="mono" style="font-size:11px;color:var(--ink-3)">${esc(p.code)}</span></div>
                    <div style="font-size:11.5px;color:var(--ink-2);margin-top:2px">${esc(p.phone)} · ${esc(p.address)}</div>
                    <div style="font-size:11.5px;margin-top:4px;font-weight:600">${bills.length} bill(s) · Discharge ${D.paiseToINR(sum)}</div>
                  </button>`;
        })
        .join("")}
            </div>
          </section>
          <div style="display:flex;flex-direction:column;gap:16px">
            <section class="card">
              <div class="card-header">
                <div><h2>${esc(activePatient.name)} (${esc(activePatient.code)})</h2><p class="card-subtitle">${esc(activePatient.phone)} · ${esc(activePatient.address)}</p></div>
                <div style="display:flex;gap:10px"><div class="kv-cell"><span>Bills</span><strong class="mono">${patientBills.length}</strong></div>${isOwner ? `<div class="kv-cell"><span>Gross Profit</span><strong class="mono" style="color:var(--ok)">${D.paiseToINR(grossProfit)}</strong></div>` : ""}</div>
              </div>
              <table class="data-table data-table-compact">
                <thead><tr><th>Bill No</th><th>Date</th><th>Customer</th><th>Address</th><th class="num">Amount</th></tr></thead>
                <tbody>${patientBills.length === 0 ? `<tr><td colspan="5" style="text-align:center;padding:18px;color:var(--ink-3)">No bills.</td></tr>` : patientBills.map((b) => `<tr class="clickable ${activeBill?.id === b.id ? "row-selected" : ""}" data-pick-pbill="${b.id}"><td class="mono"><strong>${esc(b.no)}</strong></td><td class="mono">${D.formatDateDisplay(b.date)}</td><td>${esc(b.customerName)}</td><td>${esc(b.customerAddress)}</td><td class="num mono"><strong>${D.paiseToINR(b.netPaise)}</strong></td></tr>`).join("")}</tbody>
              </table>
            </section>
            ${activeBill
        ? `<section class="card"><div class="card-header"><div><h3>Items — ${esc(activeBill.no)}</h3></div></div><table class="data-table data-table-compact"><thead><tr><th>Product</th><th>Pack</th><th>Batch</th><th>Expiry</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>${activeBill.lines.map((l) => `<tr><td><strong>${esc(l.name)}</strong></td><td>${esc(l.pack)}</td><td class="mono">${esc(l.batchNo)}</td><td class="mono">${esc(l.expiry)}</td><td class="num mono">${l.qtyUnits}</td><td class="num mono">${D.paiseToINR(l.mrpPerPackPaise)}</td><td class="num mono"><strong>${D.paiseToINR(l.netPaise)}</strong></td></tr>`).join("")}</tbody></table></section>`
        : ""
      }
            <section class="card card-compact">
              <div class="form-grid cols-5">
                <div class="kv-cell"><span>Total of Bills</span><strong class="mono">${D.paiseToINR(totalBills)}</strong></div>
                <div class="kv-cell"><span>Less Returns</span><strong class="mono">${D.paiseToINR(totalReturns)}</strong></div>
                <div class="kv-cell" style="background:var(--bg-obsidian);color:#fff"><span style="color:rgba(255,255,255,0.65)">Discharge Total</span><strong class="mono">${D.paiseToINR(dischargeTotal)}</strong></div>
                <div class="kv-cell"><span>Paid</span><strong class="mono">${D.paiseToINR(totalPaid)}</strong></div>
                <div class="kv-cell"><span>Balance Due</span><strong class="mono" style="color:var(--bad)">${D.paiseToINR(balanceDue)}</strong></div>
              </div>
            </section>
          </div>
        </div>
      </div>`;
  };

  // ---------- Screen 9: MIS Reports ----------
  const renderMisScreen = () => {
    const isOwner = state.role === "owner";
    let tab = state.screenTabs.mis;
    if (!isOwner && tab.startsWith("profit")) { tab = "doctor-product"; state.screenTabs.mis = tab; }
    return `
      <div class="screen-stack">
        <div class="screen-head">
          <div class="screen-title-wrap"><h1>MIS Reports</h1><p>Doctor-Product, Doctor-Patient &amp; Owner-only Profit views</p></div>
          <div class="tab-bar">
            <button type="button" class="tab-btn ${tab === "doctor-product" ? "active" : ""}" data-tab-switch="mis:doctor-product">Doctor - Product</button>
            <button type="button" class="tab-btn ${tab === "doctor-patient" ? "active" : ""}" data-tab-switch="mis:doctor-patient">Doctor - Patient</button>
            ${isOwner
        ? `<button type="button" class="tab-btn ${tab === "profit-date" ? "active" : ""}" data-tab-switch="mis:profit-date">Profit Datewise</button>
                   <button type="button" class="tab-btn ${tab === "profit-product" ? "active" : ""}" data-tab-switch="mis:profit-product">Profit Productwise</button>
                   <button type="button" class="tab-btn ${tab === "profit-doctor" ? "active" : ""}" data-tab-switch="mis:profit-doctor">Profit Doctorwise</button>`
        : ""
      }
          </div>
        </div>
        ${renderMisBody(tab)}
      </div>`;
  };

  const renderMisBody = (tab) => {
    const activeSales = D.sales.filter((s) => !s.cancelled);
    if (tab === "doctor-product") {
      const map = new Map();
      activeSales.forEach((s) => s.lines.forEach((l) => {
        if (!map.has(l.productId)) map.set(l.productId, { name: l.name, pack: l.pack, sold: 0, ret: 0, amt: 0, bills: new Set() });
        const r = map.get(l.productId); r.sold += l.qtyUnits; r.amt += l.netPaise; r.bills.add(s.id);
      }));
      D.saleReturns.forEach((sr) => sr.lines.forEach((l) => { if (map.has(l.productId)) { map.get(l.productId).ret += l.qtyUnits; map.get(l.productId).amt -= l.amountPaise; } }));
      return `<section class="card"><div class="card-header"><div><h2>Doctor - Product</h2></div></div><table class="data-table"><thead><tr><th>Product</th><th>Pack</th><th class="num">Sold</th><th class="num">Returned</th><th class="num">Net Qty</th><th class="num">Amount</th><th class="num">Bills</th></tr></thead><tbody>${Array.from(map.values()).map((r) => `<tr><td><strong>${esc(r.name)}</strong></td><td>${esc(r.pack)}</td><td class="num mono">${r.sold}</td><td class="num mono">${r.ret}</td><td class="num mono"><strong>${r.sold - r.ret}</strong></td><td class="num mono">${D.paiseToINR(r.amt)}</td><td class="num mono">${r.bills.size}</td></tr>`).join("")}</tbody></table></section>`;
    }
    if (tab === "doctor-patient") {
      return `<section class="card"><div class="card-header"><div><h2>Doctor - Patient</h2><p class="card-subtitle">Click row to open bill</p></div></div><table class="data-table"><thead><tr><th>Date</th><th>Bill No</th><th>Doctor</th><th>Customer</th><th>Address</th><th class="num">Amount</th></tr></thead><tbody>${activeSales.filter((s) => s.doctorId).map((s) => `<tr class="clickable" data-view-sale="${s.id}"><td class="mono">${D.formatDateDisplay(s.date)}</td><td class="mono"><strong>${esc(s.no)}</strong></td><td>${esc(s.doctorName)}</td><td>${esc(s.customerName)}</td><td>${esc(s.customerAddress)}</td><td class="num mono"><strong>${D.paiseToINR(s.netPaise)}</strong></td></tr>`).join("")}</tbody></table></section>`;
    }
    if (tab === "profit-date") {
      const byDate = new Map();
      activeSales.forEach((s) => { if (!byDate.has(s.date)) byDate.set(s.date, { date: s.date, sales: 0, cost: 0 }); byDate.get(s.date).sales += s.taxablePaise; byDate.get(s.date).cost += s.costPaise; });
      return `
        <section class="card"><div class="card-header"><div><h2>Datewise Sales &amp; Profit (Owner Only)</h2></div></div>${renderDashlyChart(D.dailyTrendSeries.slice(-10), true)}</section>
        <section class="card"><table class="data-table"><thead><tr><th>Date</th><th class="num">Sales (excl. GST)</th><th class="num">Cost</th><th class="num">Gross Profit</th><th class="num">Margin %</th></tr></thead><tbody>${Array.from(byDate.values()).map((r) => { const p = r.sales - r.cost; return `<tr><td class="mono">${D.formatDateDisplay(r.date)}</td><td class="num mono">${D.paiseToINR(r.sales)}</td><td class="num mono">${D.paiseToINR(r.cost)}</td><td class="num mono" style="color:var(--ok)"><strong>${D.paiseToINR(p)}</strong></td><td class="num mono">${r.sales ? ((p / r.sales) * 100).toFixed(2) : "0.00"}%</td></tr>`; }).join("")}</tbody></table></section>`;
    }
    if (tab === "profit-product") {
      const map = new Map();
      activeSales.forEach((s) => s.lines.forEach((l) => { if (!map.has(l.productId)) map.set(l.productId, { name: l.name, qty: 0, sales: 0, cost: 0 }); const r = map.get(l.productId); r.qty += l.qtyUnits; r.sales += l.taxablePaise; r.cost += l.costAmountPaise; }));
      return `<section class="card"><div class="card-header"><div><h2>Profit Productwise (Owner Only)</h2></div></div><table class="data-table"><thead><tr><th>Product</th><th class="num">Net Qty</th><th class="num">Sales (excl. GST)</th><th class="num">Cost</th><th class="num">Profit</th><th class="num">Margin %</th></tr></thead><tbody>${Array.from(map.values()).map((r) => { const p = r.sales - r.cost; return `<tr><td><strong>${esc(r.name)}</strong></td><td class="num mono">${r.qty}</td><td class="num mono">${D.paiseToINR(r.sales)}</td><td class="num mono">${D.paiseToINR(r.cost)}</td><td class="num mono" style="color:var(--ok)"><strong>${D.paiseToINR(p)}</strong></td><td class="num mono">${r.sales ? ((p / r.sales) * 100).toFixed(2) : "0.00"}%</td></tr>`; }).join("")}</tbody></table></section>`;
    }
    const docMap = new Map();
    activeSales.forEach((s) => { const lbl = s.doctorName || "No doctor"; if (!docMap.has(lbl)) docMap.set(lbl, { doctor: lbl, bills: 0, sales: 0, cost: 0 }); const r = docMap.get(lbl); r.bills += 1; r.sales += s.taxablePaise; r.cost += s.costPaise; });
    return `<section class="card"><div class="card-header"><div><h2>Profit Doctorwise (Owner Only)</h2><p class="card-subtitle">Includes "No doctor" row</p></div></div><table class="data-table"><thead><tr><th>Doctor</th><th class="num">Bills</th><th class="num">Sales (excl. GST)</th><th class="num">Cost</th><th class="num">Profit</th><th class="num">Margin %</th></tr></thead><tbody>${Array.from(docMap.values()).map((r) => { const p = r.sales - r.cost; return `<tr><td><strong>${esc(r.doctor)}</strong></td><td class="num mono">${r.bills}</td><td class="num mono">${D.paiseToINR(r.sales)}</td><td class="num mono">${D.paiseToINR(r.cost)}</td><td class="num mono" style="color:var(--ok)"><strong>${D.paiseToINR(p)}</strong></td><td class="num mono">${r.sales ? ((p / r.sales) * 100).toFixed(2) : "0.00"}%</td></tr>`; }).join("")}</tbody></table></section>`;
  };

  // ---------- Screen 10: Statutory & Stock Reports ----------
  const renderStatutoryScreen = () => {
    const tab = state.screenTabs.statutory;
    const isOwner = state.role === "owner";
    return `
      <div class="screen-stack">
        <div class="screen-head">
          <div class="screen-title-wrap"><h1>Stock, Expiry, GST Summary &amp; Schedule H1</h1><p>Stock valuation · Expired/30/60/90d expiry · Accountant GST summary · Printable H1 register</p></div>
          <div class="tab-bar">
            <button type="button" class="tab-btn ${tab === "stock" ? "active" : ""}" data-tab-switch="statutory:stock">Stock &amp; Low Stock</button>
            <button type="button" class="tab-btn ${tab === "expiry" ? "active" : ""}" data-tab-switch="statutory:expiry">Expiry List</button>
            <button type="button" class="tab-btn ${tab === "gst" ? "active" : ""}" data-tab-switch="statutory:gst">GST Summary</button>
            <button type="button" class="tab-btn ${tab === "h1" ? "active" : ""}" data-tab-switch="statutory:h1">Schedule H1 Register</button>
          </div>
        </div>
        ${tab === "stock"
        ? `<section class="card"><div class="card-header"><div><h2>Current Stock &amp; Valuation</h2></div></div><table class="data-table"><thead><tr><th>Product</th><th>Pack</th><th>Rack</th><th>Current Stock</th><th class="num">Reorder</th>${isOwner ? '<th class="num">Cost Value</th>' : ""}<th class="num">MRP Value</th><th>Status</th></tr></thead><tbody>${D.products.map((p) => { const qty = getProductTotalStock(p.id); const bs = D.batches.filter((b) => b.productId === p.id && !isExpired(b.expiry)); const costVal = bs.reduce((a, b) => a + Math.round(b.qtyUnits * b.costPerUnitPaise), 0); const mrpVal = bs.reduce((a, b) => a + Math.round((b.qtyUnits * b.mrpPerPackPaise) / p.unitsPerPack), 0); const low = qty <= p.reorderLevel; return `<tr><td><strong>${esc(p.name)}</strong>${p.schedule === "X" ? ' <span class="status-pill status-expired">Sch X</span>' : ""}</td><td>${esc(p.pack)}</td><td class="mono">${esc(p.rack)}</td><td><strong>${D.formatQtyUnits(qty, p.unitsPerPack, p.unit)}</strong></td><td class="num mono">${p.reorderLevel} ${p.unit}</td>${isOwner ? `<td class="num mono">${D.paiseToINR(costVal)}</td>` : ""}<td class="num mono">${D.paiseToINR(mrpVal)}</td><td><span class="status-pill ${low ? "status-part" : "status-paid"}">${low ? "Low Stock" : "Healthy"}</span></td></tr>`; }).join("")}</tbody></table></section>`
        : tab === "expiry"
          ? `<section class="card"><div class="card-header"><div><h2>Expiry List (Expired, 30 / 60 / 90 Days)</h2></div></div><table class="data-table"><thead><tr><th>Product</th><th>Batch</th><th>Expiry</th><th class="num">Days</th><th>Stock</th><th>Bucket</th></tr></thead><tbody>${D.batches.filter((b) => D.daysUntilExpiry(b.expiry) <= 90).map((b) => { const p = getProductById(b.productId); const days = D.daysUntilExpiry(b.expiry); const bucket = days < 0 ? "EXPIRED" : days <= 30 ? "≤ 30 Days" : days <= 60 ? "≤ 60 Days" : "≤ 90 Days"; return `<tr><td><strong>${esc(p?.name)}</strong></td><td class="mono">${esc(b.batchNo)}</td><td class="mono">${b.expiry}</td><td class="num mono">${days}</td><td>${D.formatQtyUnits(b.qtyUnits, p?.unitsPerPack || 1, p?.unit)}</td><td><span class="status-pill ${days < 0 ? "status-expired" : "status-part"}">${bucket}</span></td></tr>`; }).join("")}</tbody></table></section>`
          : tab === "gst"
            ? `<section class="card"><div class="card-header"><div><h2>GST Summary by Rate &amp; HSN (For Accountant)</h2></div></div><table class="data-table"><thead><tr><th>Source</th><th>HSN</th><th class="num">GST %</th><th class="num">Taxable</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">Total Tax</th></tr></thead><tbody>${(() => { const rows = []; D.sales.filter((s) => !s.cancelled).forEach((s) => s.lines.forEach((l) => rows.push({ src: "Sale", hsn: getProductById(l.productId)?.hsn || "30049099", rate: l.gstRate, tax: l.taxablePaise, cgst: l.cgstPaise, sgst: l.sgstPaise }))); D.purchases.filter((p) => !p.cancelled).forEach((p) => rows.push({ src: "Purchase", hsn: p.lines[0]?.hsn || "30049099", rate: p.lines[0]?.gstRate || 5, tax: p.taxablePaise, cgst: p.cgstPaise, sgst: p.sgstPaise })); return rows.map((r) => `<tr><td>${r.src}</td><td class="mono">${r.hsn}</td><td class="num mono">${r.rate}%</td><td class="num mono">${D.paiseToINR(r.tax)}</td><td class="num mono">${D.paiseToINR(r.cgst)}</td><td class="num mono">${D.paiseToINR(r.sgst)}</td><td class="num mono"><strong>${D.paiseToINR(r.cgst + r.sgst)}</strong></td></tr>`).join(""); })()}</tbody></table></section>`
            : `<div class="screen-stack"><div class="inline-alert inline-alert-warning"><strong>Schedule X Compliance Note:</strong> Schedule X needs separate licence, duplicate prescription and records; the software only flags such items. Confirm with the pharmacist.</div><section class="card"><div class="card-header"><div><h2>Schedule H1 Register</h2><p class="card-subtitle">Kept at least 3 years · Printable</p></div><button type="button" class="btn btn-ghost-outline btn-sm" onclick="window.print()">Print Register</button></div><table class="data-table"><thead><tr><th>Date</th><th>Prescriber</th><th>Patient</th><th>Drug</th><th class="num">Qty</th><th>Batch</th><th>Bill No</th></tr></thead><tbody>${D.sales.filter((s) => !s.cancelled).flatMap((s) => s.lines.filter((l) => l.schedule === "H1").map((l) => ({ s, l }))).map(({ s, l }) => `<tr><td class="mono">${D.formatDateDisplay(s.date)}</td><td><strong>${esc(s.doctorName)}</strong><br><small>${esc(s.doctorAddress)}</small></td><td>${esc(s.customerName)}</td><td><strong>${esc(l.name)}</strong></td><td class="num mono">${l.qtyUnits} ${l.unit}</td><td class="mono">${esc(l.batchNo)}</td><td class="mono">${esc(s.no)}</td></tr>`).join("")}</tbody></table></section></div>`
      }
      </div>`;
  };

  // ---------- Screen 11: Masters & Settings ----------
  const renderMastersScreen = () => {
    const isOwner = state.role === "owner";
    let tab = state.screenTabs.masters;
    if (!isOwner && (tab === "users" || tab === "settings")) { tab = "products"; state.screenTabs.masters = tab; }
    return `
      <div class="screen-stack">
        <div class="screen-head">
          <div class="screen-title-wrap"><h1>Masters &amp; Settings</h1><p>Products, Vendors, Doctors, Customers · Users &amp; Settings Owner-only</p></div>
          <div class="tab-bar">
            <button type="button" class="tab-btn ${tab === "products" ? "active" : ""}" data-tab-switch="masters:products">Products</button>
            <button type="button" class="tab-btn ${tab === "vendors" ? "active" : ""}" data-tab-switch="masters:vendors">Vendors</button>
            <button type="button" class="tab-btn ${tab === "doctors" ? "active" : ""}" data-tab-switch="masters:doctors">Doctors</button>
            <button type="button" class="tab-btn ${tab === "customers" ? "active" : ""}" data-tab-switch="masters:customers">Customers</button>
            ${isOwner ? `<button type="button" class="tab-btn ${tab === "users" ? "active" : ""}" data-tab-switch="masters:users">Users</button><button type="button" class="tab-btn ${tab === "settings" ? "active" : ""}" data-tab-switch="masters:settings">Settings</button>` : ""}
          </div>
        </div>
        ${tab === "products"
        ? `<section class="card"><div class="card-header"><div><h2>Products Master</h2></div><div style="display:flex;gap:8px"><button type="button" class="btn btn-ghost-outline btn-sm" id="open-csv-import-btn">Import Opening Stock (CSV)</button><button type="button" class="btn btn-obsidian btn-sm" id="masters-new-prod-btn">+ Add Product</button></div></div><div class="table-scroll"><table class="data-table data-table-compact"><thead><tr><th>Name</th><th>MFG</th><th>Pack</th><th>Content &amp; Strength</th><th>HSN</th><th class="num">GST%</th><th>Schedule</th><th>Rack</th><th class="num">Reorder</th></tr></thead><tbody>${D.products.map((p) => `<tr><td><strong>${esc(p.name)}</strong></td><td>${esc(p.manufacturer)}</td><td>${esc(p.pack)} (${p.unitsPerPack} ${p.unit})</td><td>${esc(p.content)} ${esc(p.strength)}</td><td class="mono">${esc(p.hsn)}</td><td class="num mono">${p.gstRate}%</td><td><span class="status-pill ${p.schedule === "X" ? "status-expired" : p.schedule === "H1" ? "status-part" : "status-neutral"}">${p.schedule}</span></td><td class="mono">${esc(p.rack)}</td><td class="num mono">${p.reorderLevel}</td></tr>`).join("")}</tbody></table></div></section>`
        : tab === "vendors"
          ? `<section class="card"><div class="card-header"><div><h2>Vendors</h2></div><button type="button" class="btn btn-obsidian btn-sm" id="masters-new-vend-btn">+ Add Vendor</button></div><table class="data-table"><thead><tr><th>Name</th><th>Address</th><th>Phone</th><th>GSTIN</th><th>Drug Licence</th><th>State</th></tr></thead><tbody>${D.vendors.map((v) => `<tr><td><strong>${esc(v.name)}</strong></td><td>${esc(v.address)}</td><td class="mono">${esc(v.phone)}</td><td class="mono">${esc(v.gstin)}</td><td class="mono">${esc(v.drugLicenceNo)}</td><td>${esc(v.state)}</td></tr>`).join("")}</tbody></table></section>`
          : tab === "doctors"
            ? `<section class="card"><div class="card-header"><div><h2>Doctors</h2></div></div><table class="data-table"><thead><tr><th>Name</th><th>Address</th><th>Phone</th><th>Reg No</th></tr></thead><tbody>${D.doctors.map((d) => `<tr><td><strong>${esc(d.name)}</strong></td><td>${esc(d.address)}</td><td class="mono">${esc(d.phone)}</td><td class="mono">${esc(d.regNo)}</td></tr>`).join("")}</tbody></table></section>`
            : tab === "customers"
              ? `<section class="card"><div class="card-header"><div><h2>Customers</h2></div></div><table class="data-table"><thead><tr><th>Code</th><th>Name</th><th>Phone</th><th>Address</th></tr></thead><tbody>${D.customers.map((c) => `<tr><td class="mono">${esc(c.code)}</td><td><strong>${esc(c.name)}</strong></td><td class="mono">${esc(c.phone || "—")}</td><td>${esc(c.address)}</td></tr>`).join("")}</tbody></table></section>`
              : tab === "users"
                ? `<section class="card"><div class="card-header"><div><h2>Users (Owner Only)</h2></div></div><table class="data-table"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Status</th></tr></thead><tbody>${D.users.map((u) => `<tr><td><strong>${esc(u.name)}</strong></td><td class="mono">${esc(u.username)}</td><td>${u.role.toUpperCase()}</td><td><span class="status-pill status-paid">${u.active ? "Active" : "Inactive"}</span></td></tr>`).join("")}</tbody></table></section>`
                : `<section class="card"><div class="card-header"><div><h2>Settings (Owner Only)</h2></div></div><form id="settings-form" class="form-grid cols-3" style="gap:12px"><div class="field-group"><label>Shop Name</label><input type="text" id="set-shop" value="${esc(D.settings.shopName)}" /></div><div class="field-group"><label>Phone</label><input type="text" id="set-phone" value="${esc(D.settings.phone)}" /></div><div class="field-group"><label>GSTIN</label><input type="text" class="mono" id="set-gstin" value="${esc(D.settings.gstin)}" /></div><div class="field-group" style="grid-column:span 2"><label>Address</label><input type="text" id="set-addr" value="${esc(D.settings.address)}" /></div><div class="field-group"><label>State</label><input type="text" id="set-state" value="${esc(D.settings.state)}" /></div><div class="field-group" style="grid-column:span 2"><label>Drug Licence Nos</label><input type="text" class="mono" id="set-dl" value="${esc(D.settings.drugLicenceNos)}" /></div><div class="field-group"><label>FY Start Month</label><input type="number" value="${D.settings.fyStartMonth}" readonly /></div><div class="field-group"><label>Sale Round Off</label><select id="set-round"><option value="none" ${D.settings.roundSale === "none" ? "selected" : ""}>None (keep paise)</option><option value="nearest" ${D.settings.roundSale === "nearest" ? "selected" : ""}>Nearest Rupee</option></select></div><div class="field-group"><label>Expiry Warn Days</label><input type="number" id="set-exp-warn" value="${D.settings.expiryWarnDays}" /></div><div class="field-group"><label>First Day Opening Cash (₹)</label><input type="number" step="0.01" id="set-open-cash" value="${(D.settings.firstOpeningCashPaise / 100).toFixed(2)}" /></div><div style="grid-column:span 3;display:flex;justify-content:flex-end"><button type="submit" class="btn btn-accent">Save Settings</button></div></form></section>`
      }
      </div>`;
  };

  // ---------- Modals & Actions ----------
  const openModal = (id) => $(`#${id}`).classList.remove("hidden");
  const closeModal = (id) => $(`#${id}`).classList.add("hidden");

  let f4Timer = null;
  const runF4Search = (query) => {
    const q = query.trim().toLowerCase();
    state.f4Results = !q
      ? D.products.slice(0, 20)
      : [...D.products.filter((p) => p.name.toLowerCase().startsWith(q)), ...D.products.filter((p) => !p.name.toLowerCase().startsWith(q) && (p.name.toLowerCase().includes(q) || p.content.toLowerCase().includes(q)))].slice(0, 20);
    state.f4SelectedIndex = 0;
    renderF4Table();
  };

  const renderF4Table = () => {
    $("#f4-tbody").innerHTML = state.f4Results
      .map((p, idx) => {
        const stock = getProductTotalStock(p.id);
        const batches = getBatchesForProduct(p.id);
        const latestMrp = batches[batches.length - 1]?.mrpPerPackPaise || 0;
        const hasUnexpired = batches.some((b) => !isExpired(b.expiry) && b.qtyUnits > 0);
        return `<tr class="clickable ${idx === state.f4SelectedIndex ? "row-selected" : ""}" data-f4-pick="${p.id}">
          <td><strong>${esc(p.name)}</strong><br><small style="color:var(--ink-3)">${esc(p.content)} ${esc(p.strength)}</small></td>
          <td>${esc(p.pack)}</td><td>${esc(p.manufacturer)}</td><td class="mono">${esc(p.rack)}</td>
          <td>${D.formatQtyUnits(stock, p.unitsPerPack, p.unit)}</td><td class="mono">${esc(p.xs)}</td>
          <td class="mono">${p.gstRate}%</td><td class="num mono">${D.paiseToINR(latestMrp)}</td>
          <td><span class="status-pill ${hasUnexpired ? "status-paid" : "status-expired"}">${hasUnexpired ? "In Stock" : "EXPIRED / OUT"}</span></td>
        </tr>`;
      })
      .join("");
  };

  const openF4Modal = () => {
    openModal("f4-modal");
    const input = $("#f4-search-input");
    input.value = "";
    runF4Search("");
    setTimeout(() => input.focus(), 40);
  };

  const pickProductFromF4 = (productId) => {
    const prod = getProductById(productId);
    const validBatch = getBatchesForProduct(productId).find((b) => !isExpired(b.expiry) && b.qtyUnits > 0);
    if (!validBatch) return toast(`EXPIRED / OUT OF STOCK: ${prod.name} cannot be billed.`, "danger");
    if (state.activeScreen !== "sale") navigate("sale", "new");
    state.saleDraft.lines.push({ productId: prod.id, batchId: validBatch.id, qtyUnits: Math.min(prod.unitsPerPack, validBatch.qtyUnits), freeUnits: 0, discPct: 0 });
    state.selectedSaleRowIdx = state.saleDraft.lines.length - 1;
    closeModal("f4-modal");
    renderScreen();
    toast(`Added ${prod.name} (${validBatch.batchNo})`, "success");
  };

  const openF11Modal = () => {
    const line = state.saleDraft.lines[state.selectedSaleRowIdx];
    const prod = line ? getProductById(line.productId) : null;
    if (!prod) return;
    const subs = D.products.filter((p) => p.id !== prod.id && p.content.toLowerCase() === prod.content.toLowerCase() && p.strength.toLowerCase() === prod.strength.toLowerCase());
    $("#f11-title").textContent = `Substitutes · ${prod.name}`;
    $("#f11-body").innerHTML = subs.length === 0
      ? `<p class="muted-note">No alternate brands with identical salt &amp; strength found.</p>`
      : `<table class="data-table"><thead><tr><th>Product</th><th>MFG</th><th>Pack</th><th>Rack</th><th>Stock</th><th>Action</th></tr></thead><tbody>${subs.map((s) => `<tr><td><strong>${esc(s.name)}</strong></td><td>${esc(s.manufacturer)}</td><td>${esc(s.pack)}</td><td class="mono">${esc(s.rack)}</td><td>${D.formatQtyUnits(getProductTotalStock(s.id), s.unitsPerPack, s.unit)}</td><td><button type="button" class="btn btn-obsidian btn-sm" data-swap-sub="${s.id}">Use Substitute</button></td></tr>`).join("")}</tbody></table>`;
    openModal("f11-modal");
  };

  const openBillPrintModal = (bill, format = "a5") => {
    $("#generic-modal-eyebrow").textContent = "Invoice Print Preview (A5 & 80mm)";
    $("#generic-modal-title").textContent = `Tax Invoice · ${bill.no}`;
    $("#generic-modal-body").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div class="tab-bar">
          <button type="button" class="tab-btn ${format === "a5" ? "active" : ""}" data-print-fmt="a5:${bill.id}">A5 Format</button>
          <button type="button" class="tab-btn ${format === "80mm" ? "active" : ""}" data-print-fmt="80mm:${bill.id}">80mm Thermal</button>
        </div>
        <button type="button" class="btn btn-accent btn-sm" onclick="window.print()">Print</button>
      </div>
      <div class="print-sheet format-${format}">
        <div style="text-align:center;border-bottom:1px dashed #ccc;padding-bottom:8px;margin-bottom:8px">
          <strong style="font-size:15px">${esc(D.settings.shopName)}</strong><br>
          <small>${esc(D.settings.address)}<br>GSTIN: ${esc(D.settings.gstin)} · DL: ${esc(D.settings.drugLicenceNos)}</small>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:8px">
          <div>Bill: <strong>${esc(bill.no)}</strong> (${esc(bill.type)})<br>Patient: ${esc(bill.customerName)}</div>
          <div style="text-align:right">Date: ${D.formatDateDisplay(bill.date)} ${esc(bill.time || "")}<br>Dr: ${esc(bill.doctorName || "Self")}</div>
        </div>
        <table class="data-table data-table-compact">
          <thead><tr><th>Item</th><th>Batch</th><th>Exp</th><th class="num">Qty</th><th class="num">Net</th></tr></thead>
          <tbody>${bill.lines.map((l) => `<tr><td>${esc(l.name)}</td><td class="mono">${esc(l.batchNo)}</td><td class="mono">${esc(l.expiry)}</td><td class="num mono">${l.qtyUnits}</td><td class="num mono">${D.paiseToPlain(l.netPaise)}</td></tr>`).join("")}</tbody>
        </table>
        <div style="text-align:right;margin-top:10px;border-top:1px dashed #ccc;padding-top:8px">
          <div>Taxable: ${D.paiseToINR(bill.taxablePaise)} · CGST+SGST: ${D.paiseToINR(bill.gstPaise)}</div>
          <strong style="font-size:16px">NET PAYABLE: ${D.paiseToINR(bill.netPaise)}</strong>
        </div>
      </div>`;
    openModal("generic-modal");
  };

  const renderScreen = () => {
    const main = $("#main-content");
    switch (state.activeScreen) {
      case "dashboard": main.innerHTML = renderDashboard(); break;
      case "sale": main.innerHTML = renderSaleScreen(); if (state.screenTabs.sale === "return") renderSaleReturnLines(); break;
      case "purchase": main.innerHTML = renderPurchaseScreen(); break;
      case "daily": main.innerHTML = renderDailyScreen(); break;
      case "payments": main.innerHTML = renderPaymentsScreen(); break;
      case "ledger": main.innerHTML = renderLedgerScreen(); break;
      case "patients": main.innerHTML = renderPatientBillsScreen(); break;
      case "mis": main.innerHTML = renderMisScreen(); break;
      case "statutory": main.innerHTML = renderStatutoryScreen(); break;
      case "masters": main.innerHTML = renderMastersScreen(); break;
    }
  };

  const renderSaleReturnLines = () => {
    const sel = $("#sr-bill-select"), box = $("#sr-lines-box");
    if (!sel || !box) return;
    const bill = D.sales.find((s) => s.id === sel.value);
    if (!bill) return;
    box.innerHTML = `<table class="data-table data-table-compact"><thead><tr><th>Item</th><th>Batch</th><th class="num">Sold</th><th class="num">Return Qty</th></tr></thead><tbody>${bill.lines.map((l, i) => `<tr><td><strong>${esc(l.name)}</strong>${isExpired(l.expiry) ? ' <span class="status-pill status-expired">Expired (unsaleable)</span>' : ""}</td><td class="mono">${esc(l.batchNo)}</td><td class="num mono">${l.qtyUnits}</td><td class="num"><input type="number" class="table-input num" min="0" max="${l.qtyUnits}" value="${i === 0 ? 1 : 0}" data-sr-qty="${i}" style="width:70px" /></td></tr>`).join("")}</tbody></table>`;
  };

  const saveSale = (andPrint = false) => {
    const d = state.saleDraft;
    if (d.lines.length === 0) return toast("Add at least one medicine row.", "danger");
    if (d.type === "Credit" && (!d.customerName.trim() || !d.customerPhone.trim())) return toast("Customer name and phone are compulsory for Credit bills.", "danger");
    const calc = computeSaleDraftTotals(d);
    if (calc.lines.some((l) => l.prod && ["H", "H1", "X"].includes(l.prod.schedule)) && !d.doctorId) return toast("Prescribed by DR is compulsory for Schedule H, H1, or X items.", "danger");

    let existingBill = d.editingId ? D.sales.find((s) => s.id === d.editingId) : null;
    if (existingBill) existingBill.lines.forEach((ol) => { const b = D.batches.find((x) => x.id === ol.batchId); if (b) b.qtyUnits += ol.qtyUnits; });

    for (const l of calc.lines) {
      if (!l.batch || isExpired(l.batch.expiry) || l.qtyUnits <= 0 || l.qtyUnits > l.batch.qtyUnits) {
        if (existingBill) existingBill.lines.forEach((ol) => { const b = D.batches.find((x) => x.id === ol.batchId); if (b) b.qtyUnits -= ol.qtyUnits; });
        return toast(`Invalid batch or stock exceeded for ${l.prod?.name}.`, "danger");
      }
    }

    const doc = D.doctors.find((x) => x.id === d.doctorId);
    const newNo = existingBill ? existingBill.no : nextNumber("SL", D.settings.startNumbers.sale, D.sales);
    const savedObj = {
      id: existingBill ? existingBill.id : "s" + (D.sales.length + 1),
      no: newNo, fy: "2026-27", date: d.date, time: "18:10", type: d.type, customerId: d.customerId,
      customerName: d.customerName || "CASH", customerPhone: d.customerPhone || "", customerAddress: d.customerAddress || "",
      doctorId: d.doctorId, doctorName: doc?.name || "", doctorAddress: doc?.address || "",
      lines: calc.lines.map((l) => ({ productId: l.productId, batchId: l.batchId, name: l.prod.name, pack: l.prod.pack, batchNo: l.batch.batchNo, expiry: l.batch.expiry, qtyUnits: l.qtyUnits, freeUnits: l.freeUnits, unit: l.prod.unit, mrpPerPackPaise: l.mrp, discPct: l.discPct, billDiscSharePaise: l.billDiscShare, gstRate: l.gstRate, taxablePaise: l.taxable, cgstPaise: l.cgst, sgstPaise: l.sgst, netPaise: l.net, costAmountPaise: l.costAmount, schedule: l.prod.schedule })),
      billDiscPaise: d.billDiscPaise, grossPaise: calc.totalGross, discountPaise: calc.totalLineDisc, taxablePaise: calc.totalTaxable, gstPaise: calc.totalGst, netPaise: calc.finalNet, costPaise: calc.totalCost, paidPaise: d.type === "Cash" ? calc.finalNet : 0, returnedPaise: 0, cancelled: false, version: (existingBill?.version || 0) + 1,
    };

    calc.lines.forEach((l) => {
      l.batch.qtyUnits -= l.qtyUnits;
      D.stockMovements.push({ id: "sm" + (D.stockMovements.length + 1), date: d.date, productId: l.productId, batchId: l.batchId, batchNo: l.batch.batchNo, type: "Sale", refNo: newNo, partyName: savedObj.customerName, dmRef: "", inUnits: 0, outUnits: l.qtyUnits, amountPaise: l.net });
    });

    if (existingBill) Object.assign(existingBill, savedObj); else D.sales.push(savedObj);
    initSaleDraft();
    renderScreen();
    toast(`Saved ${newNo} · ${D.paiseToINR(savedObj.netPaise)}`, "success");
    if (andPrint) openBillPrintModal(savedObj, "a5");
  };

  const savePurchase = () => {
    const d = state.purchaseDraft;
    if (!d.supplierBillNo.trim()) return toast("Supplier Bill No is compulsory.", "danger");
    if (D.purchases.some((p) => !p.cancelled && p.vendorId === d.vendorId && p.supplierBillNo.trim().toLowerCase() === d.supplierBillNo.trim().toLowerCase())) {
      return toast("Duplicate supplier bill number for this vendor in the same FY.", "danger");
    }
    const calc = computePurchaseDraftTotals(d);
    for (const l of calc.lines) {
      if (!l.batchNo.trim()) return toast(`Batch is compulsory for ${l.prod?.name}.`, "danger");
      if (D.daysUntilExpiry(l.exp) < 0) return toast(`Expired batch blocked on purchase: ${l.prod?.name}`, "danger");
      if (l.mrp < l.rate) return toast(`MRP below rate is blocked for ${l.prod?.name}.`, "danger");
    }
    if (d.printedBillPaise > 0 && Math.abs(calc.diffPaise) > 100) return toast("Save blocked: difference exceeds ₹1.00.", "danger");

    const newNo = nextNumber("PR", D.settings.startNumbers.purchase, D.purchases);
    D.purchases.push({
      id: "pur" + (D.purchases.length + 1), no: newNo, fy: "2026-27", date: d.date, vendorId: d.vendorId, vendorName: calc.vendor.name, vendorState: calc.vendor.state, supplierBillNo: d.supplierBillNo.trim(), supplierBillDate: d.supplierBillDate, type: d.type, lines: calc.lines.map((l) => ({ ...l })), taxablePaise: calc.taxableSum, cgstPaise: calc.cgst, sgstPaise: calc.sgst, igstPaise: calc.igst, roundOffPaise: d.addRoundingPaise - d.lessRoundingPaise, netPaise: calc.netAmount, printedNetPaise: d.printedBillPaise || calc.netAmount, paidPaise: d.type === "Cash" ? calc.netAmount : 0, returnedPaise: 0, note: d.note, cancelled: false, version: 1,
    });
    calc.lines.forEach((l) => {
      const existing = D.batches.find((b) => b.productId === l.productId && b.batchNo === l.batchNo && b.expiry === l.exp);
      if (existing) existing.qtyUnits += l.totalUnits;
      else D.batches.push({ id: "b" + (D.batches.length + 1), productId: l.productId, batchNo: l.batchNo, expiry: l.exp, mrpPerPackPaise: l.mrp, costPerUnitPaise: l.costPerUnit, qtyUnits: l.totalUnits });
      D.stockMovements.push({ id: "sm" + (D.stockMovements.length + 1), date: d.date, productId: l.productId, batchId: existing?.id || "new", batchNo: l.batchNo, type: "Purchase", refNo: newNo, partyName: calc.vendor.name, dmRef: "", inUnits: l.totalUnits, outUnits: 0, amountPaise: l.taxable });
    });
    initPurchaseDraft();
    navigate("purchase", "list");
    toast(`Purchase ${newNo} saved (${D.paiseToINR(calc.netAmount)})`, "success");
  };

  // ---------- Event Wiring ----------
  const closeMobileSidebar = () => { $("#sidebar").classList.remove("mobile-open"); $("#sidebar-scrim").classList.add("hidden"); };
  $("#mobile-open-btn").addEventListener("click", () => { $("#sidebar").classList.add("mobile-open"); $("#sidebar-scrim").classList.remove("hidden"); });
  $("#mobile-close-btn").addEventListener("click", closeMobileSidebar);
  $("#sidebar-scrim").addEventListener("click", closeMobileSidebar);
  $("#sidebar-pin-btn").addEventListener("click", () => $("#sidebar").classList.toggle("pinned"));
  $("#brand-home-btn").addEventListener("click", () => navigate("dashboard"));
  $("#quick-sale-btn").addEventListener("click", () => navigate("sale", "new"));
  $("#quick-purchase-btn").addEventListener("click", () => navigate("purchase", "new"));
  $("#global-f4-trigger").addEventListener("click", openF4Modal);

  $("#open-login-btn").addEventListener("click", () => $("#login-screen").classList.remove("hidden"));
  $$(".role-card").forEach((card) => card.addEventListener("click", () => { $$(".role-card").forEach((c) => c.classList.remove("active")); card.classList.add("active"); $("#login-username").value = card.dataset.roleChoice === "owner" ? "owner.kulkarni" : "staff.sneha"; }));
  $("#login-form").addEventListener("submit", (e) => { e.preventDefault(); state.role = $('input[name="loginRole"]:checked').value; syncRoleChrome(); $("#login-screen").classList.add("hidden"); renderScreen(); toast(`Signed in as ${state.role}`, "success"); });

  $$(".role-pill-btn").forEach((btn) => btn.addEventListener("click", () => { state.role = btn.dataset.switchRole; syncRoleChrome(); renderScreen(); toast(`Previewing ${state.role.toUpperCase()} permissions`); }));
  $$(".nav-item").forEach((btn) => btn.addEventListener("click", () => navigate(btn.dataset.screen)));

  $("#shortcuts-btn").addEventListener("click", () => {
    $("#generic-modal-eyebrow").textContent = "Keyboard Navigation";
    $("#generic-modal-title").textContent = "Keyboard Shortcuts";
    $("#generic-modal-body").innerHTML = `<table class="data-table"><tbody>
      <tr><td><kbd>F2</kbd></td><td>New Sale</td></tr><tr><td><kbd>F3</kbd></td><td>Purchase</td></tr>
      <tr><td><kbd>F4</kbd></td><td>Medicine Search Popup</td></tr><tr><td><kbd>F8</kbd></td><td>Search in Screen</td></tr>
      <tr><td><kbd>F9</kbd></td><td>Save and Print</td></tr><tr><td><kbd>Ctrl + S</kbd></td><td>Save</td></tr>
      <tr><td><kbd>Alt + P</kbd></td><td>Hold Bill</td></tr><tr><td><kbd>F11</kbd></td><td>Substitutes</td></tr>
      <tr><td><kbd>Esc</kbd></td><td>Close Modal</td></tr>
    </tbody></table>`;
    openModal("generic-modal");
  });

  $$("[data-close-modal]").forEach((btn) => btn.addEventListener("click", () => closeModal(btn.dataset.closeModal)));
  $("#generic-modal-body").addEventListener("click", (e) => {
    const fmtBtn = e.target.closest("[data-print-fmt]");
    if (!fmtBtn) return;
    const [fmt, billId] = fmtBtn.dataset.printFmt.split(":");
    const bill = D.sales.find((s) => s.id === billId);
    if (bill) openBillPrintModal(bill, fmt);
    else {
      const calc = computeSaleDraftTotals(state.saleDraft);
      openBillPrintModal({ id: "preview", no: state.saleDraft.invoicePreview, type: state.saleDraft.type, date: state.saleDraft.date, time: "Preview", customerName: state.saleDraft.customerName, doctorName: D.doctors.find((x) => x.id === state.saleDraft.doctorId)?.name || "", lines: calc.lines.map((l) => ({ name: l.prod?.name, batchNo: l.batch?.batchNo, expiry: l.batch?.expiry, qtyUnits: l.qtyUnits, netPaise: l.net })), taxablePaise: calc.totalTaxable, gstPaise: calc.totalGst, netPaise: calc.finalNet }, fmt);
    }
  });

  $("#f4-search-input").addEventListener("input", (e) => { clearTimeout(f4Timer); f4Timer = setTimeout(() => runF4Search(e.target.value), 200); });
  $("#f4-search-input").addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); state.f4SelectedIndex = Math.min(state.f4Results.length - 1, state.f4SelectedIndex + 1); renderF4Table(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); state.f4SelectedIndex = Math.max(0, state.f4SelectedIndex - 1); renderF4Table(); }
    else if (e.key === "Enter" && state.f4Results[state.f4SelectedIndex]) { e.preventDefault(); pickProductFromF4(state.f4Results[state.f4SelectedIndex].id); }
  });
  $("#f4-tbody").addEventListener("click", (e) => { const tr = e.target.closest("[data-f4-pick]"); if (tr) pickProductFromF4(tr.dataset.f4Pick); });
  $("#f11-body").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-swap-sub]");
    if (!btn) return;
    const batch = getBatchesForProduct(btn.dataset.swapSub).find((b) => !isExpired(b.expiry) && b.qtyUnits > 0);
    if (!batch) return toast("Substitute has no unexpired stock.", "danger");
    state.saleDraft.lines[state.selectedSaleRowIdx].productId = btn.dataset.swapSub;
    state.saleDraft.lines[state.selectedSaleRowIdx].batchId = batch.id;
    closeModal("f11-modal");
    renderScreen();
    toast("Switched to substitute.", "success");
  });

  $("#main-content").addEventListener("click", (e) => {
    const navEl = e.target.closest("[data-nav]");
    if (navEl) return navigate(navEl.dataset.nav, navEl.dataset.tab || null);
    const tabEl = e.target.closest("[data-tab-switch]");
    if (tabEl) { const [scr, t] = tabEl.dataset.tabSwitch.split(":"); return navigate(scr, t); }
    const chartBtn = e.target.closest("[data-chart-range]");
    if (chartBtn) { state.chartRange = chartBtn.dataset.chartRange; return renderScreen(); }
    const dot = e.target.closest("[data-chart-idx]");
    if (dot) {
      const sliceLen = state.chartRange === "7" ? 7 : D.dailyTrendSeries.length;
      const pt = D.dailyTrendSeries.slice(-sliceLen)[Number(dot.dataset.chartIdx)];
      if (pt) toast(`${D.formatDateDisplay(pt.date)}: Sales ${D.paiseToINR(pt.salesPaise)}`);
    }
    if (e.target.closest("#sale-f4-btn")) return openF4Modal();
    if (e.target.closest("#sale-f11-btn")) return openF11Modal();
    if (e.target.closest("#sale-add-line-btn")) {
      const b = getBatchesForProduct("p2").find((x) => !isExpired(x.expiry));
      state.saleDraft.lines.push({ productId: "p2", batchId: b.id, qtyUnits: 15, freeUnits: 0, discPct: 0 });
      state.selectedSaleRowIdx = state.saleDraft.lines.length - 1;
      return renderScreen();
    }
    const selRow = e.target.closest("[data-select-sale-row]");
    if (selRow && !e.target.closest("select,input,button")) { state.selectedSaleRowIdx = Number(selRow.dataset.selectSaleRow); return renderScreen(); }
    const remSale = e.target.closest("[data-remove-sale-row]");
    if (remSale) { state.saleDraft.lines.splice(Number(remSale.dataset.removeSaleRow), 1); state.selectedSaleRowIdx = Math.max(0, state.selectedSaleRowIdx - 1); return renderScreen(); }
    if (e.target.closest("#sale-save-btn")) return saveSale(false);
    if (e.target.closest("#sale-save-print-btn")) return saveSale(true);
    if (e.target.closest("#sale-hold-btn")) { state.heldBills.push(JSON.parse(JSON.stringify(state.saleDraft))); initSaleDraft(); renderScreen(); return toast("Bill placed on Hold (Alt+P)."); }
    const resHeld = e.target.closest("[data-resume-held]");
    if (resHeld) { state.saleDraft = state.heldBills.splice(Number(resHeld.dataset.resumeHeld), 1)[0]; return renderScreen(); }
    if (e.target.closest("#sale-whatsapp-btn")) { const calc = computeSaleDraftTotals(state.saleDraft); return toast(`WhatsApp share link ready: ${D.paiseToINR(calc.finalNet)}`); }
    if (e.target.closest("#sale-pdf-btn")) {
      const calc = computeSaleDraftTotals(state.saleDraft);
      return openBillPrintModal({ id: "preview", no: state.saleDraft.invoicePreview, type: state.saleDraft.type, date: state.saleDraft.date, time: "Preview", customerName: state.saleDraft.customerName, doctorName: D.doctors.find((x) => x.id === state.saleDraft.doctorId)?.name || "", lines: calc.lines.map((l) => ({ name: l.prod?.name, batchNo: l.batch?.batchNo, expiry: l.batch?.expiry, qtyUnits: l.qtyUnits, netPaise: l.net })), taxablePaise: calc.totalTaxable, gstPaise: calc.totalGst, netPaise: calc.finalNet }, "a5");
    }
    const viewSale = e.target.closest("[data-view-sale]");
    if (viewSale) { const bill = D.sales.find((s) => s.id === viewSale.dataset.viewSale); if (bill) openBillPrintModal(bill, "a5"); }
    const editSale = e.target.closest("[data-edit-sale]");
    if (editSale) {
      const bill = D.sales.find((s) => s.id === editSale.dataset.editSale);
      if (bill) {
        state.saleDraft = { editingId: bill.id, invoicePreview: bill.no, date: bill.date, type: bill.type, customerId: bill.customerId, customerCode: D.customers.find((c) => c.id === bill.customerId)?.code || "C", customerName: bill.customerName, customerPhone: bill.customerPhone, customerAddress: bill.customerAddress, doctorId: bill.doctorId, addPaise: 0, billDiscPaise: bill.billDiscPaise || 0, cashGivenPaise: 0, lines: bill.lines.map((l) => ({ productId: l.productId, batchId: l.batchId, qtyUnits: l.qtyUnits, freeUnits: l.freeUnits || 0, discPct: l.discPct || 0 })) };
        state.selectedSaleRowIdx = 0; navigate("sale", "new"); toast(`Editing ${bill.no}`);
      }
    }
    const cancelSale = e.target.closest("[data-cancel-sale]");
    if (cancelSale) { const bill = D.sales.find((s) => s.id === cancelSale.dataset.cancelSale); if (bill) { bill.cancelled = true; bill.lines.forEach((l) => { const b = D.batches.find((x) => x.id === l.batchId); if (b) b.qtyUnits += l.qtyUnits; }); renderScreen(); toast(`Cancelled ${bill.no}`, "success"); } }
    if (e.target.closest("#bills-all-dates-btn")) { state.billsFilterDate = ""; return renderScreen(); }
    if (e.target.closest("#load-harkut-btn")) {
      state.purchaseDraft = { ...state.purchaseDraft, vendorId: "v1", type: "Credit", supplierBillNo: "I 4707", supplierBillDate: D.TODAY, addDebitNotePaise: 0, addRoundingPaise: 24, lessCreditNotePaise: 0, lessDiscountPaise: 0, lessOtherPaise: 0, lessRoundingPaise: 0, printedBillPaise: 199000, note: "Harkut Surgicals acceptance bill (I 4707)", lines: [{ productId: "p9", batchNo: "LX412", hsn: "30049099", exp: "08/28", discPct: 0, qtyPacks: 1, freePacks: 0, mrpPaise: 3800, ratePaise: 2600, gstRate: 5 }, { productId: "p10", batchNo: "RP752", hsn: "30049099", exp: "06/28", discPct: 0, qtyPacks: 1, freePacks: 0, mrpPaise: 21500, ratePaise: 16400, gstRate: 5 }, { productId: "p11", batchNo: "RP210", hsn: "30049099", exp: "06/28", discPct: 0, qtyPacks: 1, freePacks: 0, mrpPaise: 14500, ratePaise: 10500, gstRate: 5 }, { productId: "p12", batchNo: "EP18G3", hsn: "90183990", exp: "01/29", discPct: 0, qtyPacks: 1, freePacks: 0, mrpPaise: 225000, ratePaise: 160000, gstRate: 5 }] };
      renderScreen();
      return toast("Loaded Harkut Surgicals I 4707: Net ₹1,990.00", "success");
    }
    if (e.target.closest("#pur-add-row-btn")) { state.purchaseDraft.lines.push({ productId: "p2", batchNo: "PN900", hsn: "30049039", exp: "08/28", discPct: 0, qtyPacks: 5, freePacks: 0, mrpPaise: 15500, ratePaise: 11000, gstRate: 5 }); return renderScreen(); }
    const remPur = e.target.closest("[data-remove-pur-row]");
    if (remPur) { state.purchaseDraft.lines.splice(Number(remPur.dataset.removePurRow), 1); return renderScreen(); }
    if (e.target.closest("#pur-save-btn")) return savePurchase();
    const viewPur = e.target.closest("[data-view-pur]");
    if (viewPur) {
      const pur = D.purchases.find((p) => p.id === viewPur.dataset.viewPur);
      if (pur) {
        $("#generic-modal-eyebrow").textContent = "Purchase Details";
        $("#generic-modal-title").textContent = `${pur.no} · ${pur.vendorName}`;
        $("#generic-modal-body").innerHTML = `<table class="data-table data-table-compact"><thead><tr><th>Product</th><th>Batch</th><th>Exp</th><th class="num">Qty+Free</th><th class="num">Rate</th><th class="num">Taxable</th></tr></thead><tbody>${pur.lines.map((l) => `<tr><td><strong>${esc(l.name)}</strong></td><td class="mono">${esc(l.batch)}</td><td class="mono">${esc(l.exp)}</td><td class="num mono">${l.qtyPacks}+${l.freePacks}</td><td class="num mono">${D.paiseToINR(l.ratePaise)}</td><td class="num mono">${D.paiseToINR(l.amountPaise ?? l.taxable)}</td></tr>`).join("")}</tbody></table>`;
        openModal("generic-modal");
      }
    }
    const cancelPur = e.target.closest("[data-cancel-pur]");
    if (cancelPur) { const pur = D.purchases.find((p) => p.id === cancelPur.dataset.cancelPur); if (pur) { pur.cancelled = true; renderScreen(); toast(`Cancelled ${pur.no}`, "success"); } }
    const dpRow = e.target.closest("[data-open-dp]");
    if (dpRow) { const [kind, refId] = dpRow.dataset.openDp.split(":"); if (kind === "sale") { const b = D.sales.find((s) => s.id === refId); if (b) openBillPrintModal(b, "a5"); } else if (kind === "purchase") navigate("purchase", "list"); else navigate("payments", "outstanding"); }
    if (e.target.closest("#quick-add-vendor-btn") || e.target.closest("#masters-new-vend-btn")) {
      $("#generic-modal-eyebrow").textContent = "Masters"; $("#generic-modal-title").textContent = "Add New Vendor";
      $("#generic-modal-body").innerHTML = `<form id="modal-add-vendor" class="form-grid cols-2" style="gap:10px"><div class="field-group"><label>Vendor Name *</label><input id="nv-name" type="text" required /></div><div class="field-group"><label>Phone</label><input id="nv-phone" type="text" /></div><div class="field-group"><label>GSTIN</label><input id="nv-gstin" type="text" /></div><div class="field-group"><label>Drug Licence No</label><input id="nv-dl" type="text" /></div><div class="field-group"><label>State</label><input id="nv-state" type="text" value="Maharashtra" /></div><div class="field-group"><label>Address</label><input id="nv-addr" type="text" /></div><div style="grid-column:span 2;display:flex;justify-content:flex-end"><button type="submit" class="btn btn-accent">Save Vendor</button></div></form>`;
      return openModal("generic-modal");
    }
    if (e.target.closest("#quick-add-product-btn") || e.target.closest("#masters-new-prod-btn")) {
      $("#generic-modal-eyebrow").textContent = "Masters"; $("#generic-modal-title").textContent = "Add New Product";
      $("#generic-modal-body").innerHTML = `<form id="modal-add-product" class="form-grid cols-3" style="gap:10px"><div class="field-group" style="grid-column:span 2"><label>Product Name *</label><input id="np-name" type="text" required /></div><div class="field-group"><label>MFG</label><input id="np-mfg" type="text" required /></div><div class="field-group"><label>Pack</label><input id="np-pack" type="text" value="10 TAB" /></div><div class="field-group"><label>Unit</label><select id="np-unit"><option>TAB</option><option>INJ</option><option>BOTL</option><option>PCS</option></select></div><div class="field-group"><label>Units/Pack</label><input id="np-upp" type="number" value="10" /></div><div class="field-group"><label>Content</label><input id="np-content" type="text" /></div><div class="field-group"><label>HSN</label><input id="np-hsn" type="text" value="30049099" /></div><div class="field-group"><label>GST %</label><input id="np-gst" type="number" value="5" /></div><div class="field-group"><label>Schedule</label><select id="np-sch"><option>none</option><option>H</option><option>H1</option><option>X</option></select></div><div class="field-group"><label>Rack</label><input id="np-rack" type="text" value="A-01" /></div><div style="grid-column:span 3;display:flex;justify-content:flex-end"><button type="submit" class="btn btn-accent">Save Product</button></div></form>`;
      return openModal("generic-modal");
    }
    if (e.target.closest("#open-csv-import-btn")) {
      $("#generic-modal-eyebrow").textContent = "Opening Data"; $("#generic-modal-title").textContent = "Import Opening Stock (Excel / CSV)";
      $("#generic-modal-body").innerHTML = `<p class="card-subtitle" style="margin-bottom:12px">Import products, stock with batch and expiry, vendor and customer balances.</p><input type="file" accept=".csv,.xlsx" /><div style="margin-top:14px;display:flex;justify-content:flex-end"><button type="button" class="btn btn-obsidian" onclick="document.getElementById('generic-modal').classList.add('hidden')">Preview</button></div>`;
      return openModal("generic-modal");
    }
    const patBtn = e.target.closest("[data-pick-patient]");
    if (patBtn) { state.selectedPatientId = patBtn.dataset.pickPatient; state.selectedPatientBillId = D.sales.find((s) => !s.cancelled && s.customerId === state.selectedPatientId)?.id || ""; return renderScreen(); }
    const pbill = e.target.closest("[data-pick-pbill]");
    if (pbill) { state.selectedPatientBillId = pbill.dataset.pickPbill; return renderScreen(); }
    const printPat = e.target.closest("[data-print-patient]");
    if (printPat) window.print();
    if (e.target.closest("#save-counted-cash-btn")) {
      const val = Math.round(parseFloat($("#counted-cash-input").value || "0") * 100);
      let day = D.cashDays.find((c) => c.date === state.dailyCashDate);
      if (!day) D.cashDays.push({ date: state.dailyCashDate, countedCashPaise: val, note: "Saved" }); else day.countedCashPaise = val;
      renderScreen();
      return toast("Counted cash saved.", "success");
    }
    if (e.target.closest("#dp-print-btn")) return window.print();
    if (e.target.closest("#dp-export-btn") || e.target.closest("[data-export-ledger]")) return toast("Generated Excel/CSV export.", "success");
  });

  $("#main-content").addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "sale-customer-select") { const c = D.customers.find((x) => x.id === t.value); if (c) { Object.assign(state.saleDraft, { customerId: c.id, customerCode: c.code, customerName: c.name, customerPhone: c.phone, customerAddress: c.address }); renderScreen(); } }
    else if (t.id === "sale-date") state.saleDraft.date = t.value;
    else if (t.id === "sale-type") { state.saleDraft.type = t.value; renderScreen(); }
    else if (t.id === "sale-doctor-select") state.saleDraft.doctorId = t.value;
    else if (t.id === "sale-cust-name") state.saleDraft.customerName = t.value;
    else if (t.id === "sale-cust-phone") state.saleDraft.customerPhone = t.value;
    else if (t.id === "sale-cust-addr") state.saleDraft.customerAddress = t.value;
    else if (t.id === "sale-add-amt") { state.saleDraft.addPaise = Math.round(parseFloat(t.value || 0) * 100); renderScreen(); }
    else if (t.id === "sale-less-amt") { state.saleDraft.billDiscPaise = Math.round(parseFloat(t.value || 0) * 100); renderScreen(); }
    else if (t.id === "sale-cash-pay") { state.saleDraft.cashGivenPaise = Math.round(parseFloat(t.value || 0) * 100); renderScreen(); }
    else if (t.id === "panel-line-disc") { state.saleDraft.lines[state.selectedSaleRowIdx].discPct = parseFloat(t.value || 0); renderScreen(); }
    else if (t.dataset.saleProd !== undefined) { const idx = Number(t.dataset.saleProd); const b = getBatchesForProduct(t.value).find((x) => !isExpired(x.expiry) && x.qtyUnits > 0); if (!b) { toast("No unexpired stock.", "danger"); return renderScreen(); } state.saleDraft.lines[idx].productId = t.value; state.saleDraft.lines[idx].batchId = b.id; state.selectedSaleRowIdx = idx; renderScreen(); }
    else if (t.dataset.saleBatch !== undefined) { const idx = Number(t.dataset.saleBatch); state.saleDraft.lines[idx].batchId = t.value; state.selectedSaleRowIdx = idx; renderScreen(); }
    else if (t.dataset.saleQty !== undefined) { const idx = Number(t.dataset.saleQty); const b = D.batches.find((x) => x.id === state.saleDraft.lines[idx].batchId); let val = parseInt(t.value || "1", 10); if (b && val > b.qtyUnits) { val = b.qtyUnits; toast("Quantity above batch stock refused.", "danger"); } state.saleDraft.lines[idx].qtyUnits = Math.max(1, val); renderScreen(); }
    else if (t.dataset.saleFr !== undefined) state.saleDraft.lines[Number(t.dataset.saleFr)].freeUnits = parseInt(t.value || "0", 10);
    else if (t.id === "bills-date-filter") { state.billsFilterDate = t.value; renderScreen(); }
    else if (t.id === "bills-search-input") { state.billsSearch = t.value; renderScreen(); }
    else if (t.id === "sr-bill-select") renderSaleReturnLines();
    else if (t.id === "pur-vendor-select") { state.purchaseDraft.vendorId = t.value; renderScreen(); }
    else if (t.id === "pur-entry-date") state.purchaseDraft.date = t.value;
    else if (t.id === "pur-type") state.purchaseDraft.type = t.value;
    else if (t.id === "pur-bill-no") state.purchaseDraft.supplierBillNo = t.value;
    else if (t.id === "pur-bill-date") state.purchaseDraft.supplierBillDate = t.value;
    else if (t.id === "pur-add-dn") { state.purchaseDraft.addDebitNotePaise = Math.round(parseFloat(t.value || 0) * 100); renderScreen(); }
    else if (t.id === "pur-add-round") { state.purchaseDraft.addRoundingPaise = Math.round(parseFloat(t.value || 0) * 100); renderScreen(); }
    else if (t.id === "pur-less-cn") { state.purchaseDraft.lessCreditNotePaise = Math.round(parseFloat(t.value || 0) * 100); renderScreen(); }
    else if (t.id === "pur-less-disc") { state.purchaseDraft.lessDiscountPaise = Math.round(parseFloat(t.value || 0) * 100); renderScreen(); }
    else if (t.id === "pur-less-other") { state.purchaseDraft.lessOtherPaise = Math.round(parseFloat(t.value || 0) * 100); renderScreen(); }
    else if (t.id === "pur-less-round") { state.purchaseDraft.lessRoundingPaise = Math.round(parseFloat(t.value || 0) * 100); renderScreen(); }
    else if (t.id === "pur-printed-amt") { state.purchaseDraft.printedBillPaise = Math.round(parseFloat(t.value || 0) * 100); renderScreen(); }
    else if (t.id === "pur-note") state.purchaseDraft.note = t.value;
    else if (t.dataset.purProd !== undefined) { const idx = Number(t.dataset.purProd); const p = getProductById(t.value); state.purchaseDraft.lines[idx].productId = t.value; if (p) { state.purchaseDraft.lines[idx].hsn = p.hsn; state.purchaseDraft.lines[idx].gstRate = p.gstRate; } renderScreen(); }
    else if (t.dataset.purBatch !== undefined) state.purchaseDraft.lines[Number(t.dataset.purBatch)].batchNo = t.value;
    else if (t.dataset.purHsn !== undefined) state.purchaseDraft.lines[Number(t.dataset.purHsn)].hsn = t.value;
    else if (t.dataset.purExp !== undefined) { state.purchaseDraft.lines[Number(t.dataset.purExp)].exp = t.value; renderScreen(); }
    else if (t.dataset.purDisc !== undefined) { state.purchaseDraft.lines[Number(t.dataset.purDisc)].discPct = parseFloat(t.value || 0); renderScreen(); }
    else if (t.dataset.purQty !== undefined) { state.purchaseDraft.lines[Number(t.dataset.purQty)].qtyPacks = parseInt(t.value || 1, 10); renderScreen(); }
    else if (t.dataset.purFree !== undefined) { state.purchaseDraft.lines[Number(t.dataset.purFree)].freePacks = parseInt(t.value || 0, 10); renderScreen(); }
    else if (t.dataset.purMrp !== undefined) { state.purchaseDraft.lines[Number(t.dataset.purMrp)].mrpPaise = Math.round(parseFloat(t.value || 0) * 100); renderScreen(); }
    else if (t.dataset.purRate !== undefined) { state.purchaseDraft.lines[Number(t.dataset.purRate)].ratePaise = Math.round(parseFloat(t.value || 0) * 100); renderScreen(); }
    else if (t.dataset.purGst !== undefined) { state.purchaseDraft.lines[Number(t.dataset.purGst)].gstRate = parseFloat(t.value || 0); renderScreen(); }
    else if (t.id === "daily-cash-date") { state.dailyCashDate = t.value; renderScreen(); }
    else if (t.id === "dp-from") { state.dailyPageFrom = t.value; renderScreen(); }
    else if (t.id === "dp-to") { state.dailyPageTo = t.value; renderScreen(); }
    else if (t.id === "ledger-prod-select") { state.ledgerProductId = t.value; state.ledgerBatchId = ""; renderScreen(); }
    else if (t.id === "ledger-batch-select") { state.ledgerBatchId = t.value; renderScreen(); }
    else if (t.id === "ledger-from") { state.ledgerFrom = t.value; renderScreen(); }
    else if (t.id === "ledger-to") { state.ledgerTo = t.value; renderScreen(); }
  });

  document.addEventListener("submit", (e) => {
    const f = e.target;
    if (f.id === "sale-return-form") {
      e.preventDefault();
      const bill = D.sales.find((s) => s.id === $("#sr-bill-select").value);
      if (!bill) return;
      let totalRet = 0; const retLines = [];
      $$("[data-sr-qty]", f).forEach((inp) => { const q = parseInt(inp.value || "0", 10); if (q > 0) { const line = bill.lines[Number(inp.dataset.srQty)]; const amt = Math.round((line.netPaise * q) / line.qtyUnits); totalRet += amt; const batch = D.batches.find((b) => b.id === line.batchId); if (batch && !isExpired(batch.expiry)) batch.qtyUnits += q; retLines.push({ productId: line.productId, name: line.name, batchNo: line.batchNo, qtyUnits: q, amountPaise: amt }); } });
      if (retLines.length === 0) return toast("Enter at least 1 unit.", "danger");
      const newNo = nextNumber("SR", D.settings.startNumbers.saleReturn, D.saleReturns);
      D.saleReturns.push({ id: "sr" + (D.saleReturns.length + 1), no: newNo, date: D.TODAY, originalId: bill.id, originalNo: bill.no, billType: bill.type, partyName: bill.customerName, lines: retLines, totalPaise: totalRet });
      bill.returnedPaise += totalRet;
      renderScreen();
      toast(`Processed ${newNo} (${D.paiseToINR(totalRet)})`, "success");
    } else if (f.id === "pur-return-form") {
      e.preventDefault();
      const vendor = D.vendors.find((v) => v.id === $("#pr-vendor").value), batch = D.batches.find((b) => b.id === $("#pr-batch").value), qty = parseInt($("#pr-qty").value || "0", 10);
      if (!batch || qty <= 0 || qty > batch.qtyUnits) return toast("Invalid quantity.", "danger");
      batch.qtyUnits -= qty;
      const amt = Math.round(qty * batch.costPerUnitPaise), newNo = nextNumber("DN", D.settings.startNumbers.purchaseReturn, D.purchaseReturns);
      D.purchaseReturns.push({ id: "prr" + (D.purchaseReturns.length + 1), no: newNo, date: D.TODAY, vendorName: vendor.name, batchNo: batch.batchNo, qtyUnits: qty, totalPaise: amt });
      renderScreen();
      toast(`Debit Note ${newNo} (${D.paiseToINR(amt)})`, "success");
    } else if (f.id === "money-entry-form") {
      e.preventDefault();
      const kind = f.dataset.kind, partyId = $("#me-party").value, party = (kind === "receipt" ? D.customers : D.vendors).find((x) => x.id === partyId), amt = Math.round(parseFloat($("#me-amount").value || "0") * 100);
      if (amt <= 0) return toast("Enter valid amount.", "danger");
      let rem = amt;
      (kind === "receipt" ? D.sales : D.purchases).filter((x) => !x.cancelled && (kind === "receipt" ? x.customerId === partyId : x.vendorId === partyId)).forEach((b) => { const bal = b.netPaise - b.returnedPaise - b.paidPaise; if (bal > 0 && rem > 0) { const pay = Math.min(bal, rem); b.paidPaise += pay; rem -= pay; } });
      D.moneyEntries.push({ id: "m" + (D.moneyEntries.length + 1), date: $("#me-date").value, kind, partyId, partyName: party.name, amountPaise: amt, note: $("#me-note").value || "Allocated", allocations: [] });
      renderScreen();
      toast(`Saved ${kind} (${D.paiseToINR(amt)})`, "success");
    } else if (f.id === "expense-form") {
      e.preventDefault();
      const amt = Math.round(parseFloat($("#ex-amount").value || "0") * 100);
      D.moneyEntries.push({ id: "m" + (D.moneyEntries.length + 1), date: $("#ex-date").value, kind: $("#ex-kind").value, partyId: "", partyName: $("#ex-head").value, amountPaise: amt, note: $("#ex-note").value, allocations: [] });
      renderScreen();
      toast("Cash entry saved.", "success");
    } else if (f.id === "settings-form") {
      e.preventDefault();
      Object.assign(D.settings, { shopName: $("#set-shop").value, phone: $("#set-phone").value, gstin: $("#set-gstin").value, address: $("#set-addr").value, state: $("#set-state").value, drugLicenceNos: $("#set-dl").value, roundSale: $("#set-round").value, expiryWarnDays: parseInt($("#set-exp-warn").value || "90", 10), firstOpeningCashPaise: Math.round(parseFloat($("#set-open-cash").value || "0") * 100) });
      toast("Settings updated.", "success");
    } else if (f.id === "modal-add-vendor") {
      e.preventDefault();
      const v = { id: "v" + (D.vendors.length + 1), name: $("#nv-name").value, phone: $("#nv-phone").value, gstin: $("#nv-gstin").value, drugLicenceNo: $("#nv-dl").value, state: $("#nv-state").value, address: $("#nv-addr").value, area: "" };
      D.vendors.push(v); state.purchaseDraft.vendorId = v.id; closeModal("generic-modal"); renderScreen(); toast(`Added ${v.name}`, "success");
    } else if (f.id === "modal-add-product") {
      e.preventDefault();
      const p = { id: "p" + (D.products.length + 1), name: $("#np-name").value.toUpperCase(), manufacturer: $("#np-mfg").value.toUpperCase(), pack: $("#np-pack").value, unit: $("#np-unit").value, unitsPerPack: parseInt($("#np-upp").value || "1", 10), content: $("#np-content").value, strength: "", hsn: $("#np-hsn").value, gstRate: parseFloat($("#np-gst").value || "5"), schedule: $("#np-sch").value, rack: $("#np-rack").value, reorderLevel: 20, xs: "0", active: true };
      D.products.push(p); closeModal("generic-modal"); renderScreen(); toast(`Added ${p.name}`, "success");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { ["f4-modal", "f11-modal", "generic-modal"].forEach(closeModal); closeMobileSidebar(); }
    else if (e.key === "F2") { e.preventDefault(); navigate("sale", "new"); }
    else if (e.key === "F3") { e.preventDefault(); navigate("purchase", "new"); }
    else if (e.key === "F4") { e.preventDefault(); openF4Modal(); }
    else if (e.key === "F8") { e.preventDefault(); const t = $(".screen-search-target"); if (t) t.focus(); else openF4Modal(); }
    else if (e.key === "F9" && state.activeScreen === "sale" && state.screenTabs.sale === "new") { e.preventDefault(); saveSale(true); }
    else if (e.key === "F11" && state.activeScreen === "sale" && state.screenTabs.sale === "new") { e.preventDefault(); openF11Modal(); }
    else if (e.ctrlKey && e.key.toLowerCase() === "s") { e.preventDefault(); if (state.activeScreen === "sale" && state.screenTabs.sale === "new") saveSale(false); else if (state.activeScreen === "purchase" && state.screenTabs.purchase === "new") savePurchase(); }
    else if (e.altKey && e.key.toLowerCase() === "p" && state.activeScreen === "sale" && state.screenTabs.sale === "new") { e.preventDefault(); state.heldBills.push(JSON.parse(JSON.stringify(state.saleDraft))); initSaleDraft(); renderScreen(); toast("Bill held."); }
  });

  syncRoleChrome();
  renderScreen();
})();
