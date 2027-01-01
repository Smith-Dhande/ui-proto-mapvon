/* ==========================================================================
   MAPVON Pharmacy Module — Illustrative Prototype Data & Section 9 Math
   All money stored as integer paise; stock stored as integer base units.
   Dates stored as YYYY-MM-DD (IST) and displayed as DD-MM-YYYY.
   ========================================================================== */

window.MAPVON_DATA = (() => {
  const TODAY = "2026-12-30";

  // Money helpers (Integer paise, half-up rounding per Section 2 & 9)
  const roundHalfUp = (num) => Math.floor(num + 0.5);

  const paiseToINR = (paise) => {
    const sign = paise < 0 ? "-" : "";
    const abs = Math.abs(Math.round(paise));
    const rupees = Math.floor(abs / 100);
    const rem = String(abs % 100).padStart(2, "0");
    return `${sign}₹${rupees.toLocaleString("en-IN")}.${rem}`;
  };

  const paiseToPlain = (paise) => {
    const sign = paise < 0 ? "-" : "";
    const abs = Math.abs(Math.round(paise));
    const rupees = Math.floor(abs / 100);
    const rem = String(abs % 100).padStart(2, "0");
    return `${sign}${rupees}.${rem}`;
  };

  const formatDateDisplay = (iso) => {
    if (!iso || !iso.includes("-")) return iso || "-";
    const [y, m, d] = iso.split("-");
    return `${d}-${m}-${y}`;
  };

  // Base units display: e.g. "7 strips, 3 tab" (Section 2)
  const formatQtyUnits = (qtyUnits, unitsPerPack, unitLabel = "tab") => {
    const q = Number(qtyUnits) || 0;
    const upp = Number(unitsPerPack) || 1;
    const u = unitLabel.toLowerCase();
    if (upp <= 1) return `${q} ${u}`;
    const packs = Math.floor(q / upp);
    const loose = q % upp;
    if (packs > 0 && loose > 0) return `${packs} strips, ${loose} ${u}`;
    if (packs > 0) return `${packs} strips`;
    return `${loose} ${u}`;
  };

  // Expiry MM/YY -> last day of that month (Section 2)
  const expiryEndDate = (mmYy) => {
    if (!mmYy || !mmYy.includes("/")) return null;
    const [mmStr, yyStr] = mmYy.split("/");
    const month = parseInt(mmStr, 10);
    const year = 2000 + parseInt(yyStr, 10);
    if (!month || !year) return null;
    return new Date(year, month, 0); // last day of month
  };

  const daysUntilExpiry = (mmYy, refIso = TODAY) => {
    const expDate = expiryEndDate(mmYy);
    if (!expDate) return 9999;
    const [y, m, d] = refIso.split("-").map(Number);
    const ref = new Date(y, m - 1, d);
    return Math.ceil((expDate.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
  };

  const getBillStatus = (totalPaise, returnsPaise, paidPaise) => {
    const balance = Math.max(0, totalPaise - (returnsPaise || 0) - (paidPaise || 0));
    if (balance === 0) return { label: "Paid", className: "status-paid", balance: 0 };
    if ((paidPaise || 0) === 0) return { label: "Unpaid", className: "status-unpaid", balance };
    return { label: "Part paid", className: "status-part", balance };
  };

  // Section 9 Proportional Bill Discount Split (largest remainder paise rule)
  const splitBillDiscount = (lineAfterDiscPaiseList, totalBillDiscPaise) => {
    const sumAfter = lineAfterDiscPaiseList.reduce((a, b) => a + b, 0);
    if (sumAfter <= 0 || totalBillDiscPaise <= 0) {
      return lineAfterDiscPaiseList.map(() => 0);
    }
    const exactShares = lineAfterDiscPaiseList.map((val) => (val * totalBillDiscPaise) / sumAfter);
    const floors = exactShares.map((x) => Math.floor(x));
    let remainder = totalBillDiscPaise - floors.reduce((a, b) => a + b, 0);
    const indices = exactShares
      .map((x, idx) => ({ idx, frac: x - floors[idx] }))
      .sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < remainder && i < indices.length; i++) {
      floors[indices[i].idx] += 1;
    }
    return floors;
  };

  const settings = {
    shopName: "MapVon Medical & Surgical Stores",
    address: "Shop 4, Ground Floor, Sadashiv Peth, Pune, Maharashtra 411030",
    phone: "+91 98220 44120",
    gstin: "27AABCM4821Q1Z5",
    drugLicenceNos: "MH-PZ4-210482 / MH-PZ4-210483 (20B / 21B)",
    state: "Maharashtra",
    fyStartMonth: 4,
    startNumbers: {
      sale: 41,
      purchase: 18,
      saleReturn: 5,
      purchaseReturn: 3,
      receipt: 12,
      payment: 9,
    },
    roundSale: "none", // "none" (default keeps paise) | "nearest"
    expiryWarnDays: 90,
    firstOpeningCashPaise: 1500000, // ₹15,000.00
  };

  const users = [
    { id: "u1", name: "Dr. Rajesh Kulkarni", username: "owner.kulkarni", role: "owner", active: true },
    { id: "u2", name: "Sneha Patil", username: "staff.sneha", role: "staff", active: true },
    { id: "u3", name: "Amit Deshmukh", username: "staff.amit", role: "staff", active: true },
  ];

  const products = [
    {
      id: "p1",
      name: "DOLO 650 TAB",
      manufacturer: "MICRO LABS",
      pack: "15 TAB",
      unit: "TAB",
      unitsPerPack: 15,
      content: "Paracetamol",
      strength: "650 MG",
      hsn: "30049099",
      gstRate: 5,
      schedule: "none",
      rack: "A-12",
      reorderLevel: 60,
      xs: "0",
      active: true,
    },
    {
      id: "p2",
      name: "PAN 40 TAB",
      manufacturer: "ALKEM LABS",
      pack: "15 TAB",
      unit: "TAB",
      unitsPerPack: 15,
      content: "Pantoprazole",
      strength: "40 MG",
      hsn: "30049039",
      gstRate: 5,
      schedule: "none",
      rack: "A-04",
      reorderLevel: 45,
      xs: "0",
      active: true,
    },
    {
      id: "p3",
      name: "PANTOP 40 TAB",
      manufacturer: "ARISTO PHARMA",
      pack: "15 TAB",
      unit: "TAB",
      unitsPerPack: 15,
      content: "Pantoprazole",
      strength: "40 MG",
      hsn: "30049039",
      gstRate: 5,
      schedule: "none",
      rack: "A-05",
      reorderLevel: 30,
      xs: "0",
      active: true,
    },
    {
      id: "p4",
      name: "AUGMENTIN 625 DUO",
      manufacturer: "GSK PHARMA",
      pack: "10 TAB",
      unit: "TAB",
      unitsPerPack: 10,
      content: "Amoxycillin + Clavulanic Acid",
      strength: "500MG + 125MG",
      hsn: "30041020",
      gstRate: 5,
      schedule: "H",
      rack: "B-02",
      reorderLevel: 40,
      xs: "1",
      active: true,
    },
    {
      id: "p5",
      name: "MOXIKIND-CV 625",
      manufacturer: "MANKIND",
      pack: "10 TAB",
      unit: "TAB",
      unitsPerPack: 10,
      content: "Amoxycillin + Clavulanic Acid",
      strength: "500MG + 125MG",
      hsn: "30041020",
      gstRate: 5,
      schedule: "H",
      rack: "B-03",
      reorderLevel: 30,
      xs: "0",
      active: true,
    },
    {
      id: "p6",
      name: "ALPRAX 0.5 TAB",
      manufacturer: "TORRENT PHARMA",
      pack: "15 TAB",
      unit: "TAB",
      unitsPerPack: 15,
      content: "Alprazolam",
      strength: "0.5 MG",
      hsn: "30049099",
      gstRate: 5,
      schedule: "H1",
      rack: "H1-01",
      reorderLevel: 30,
      xs: "0",
      active: true,
    },
    {
      id: "p7",
      name: "MORPHINE SULPHATE 10MG",
      manufacturer: "VERVE HEALTHCARE",
      pack: "10 TAB",
      unit: "TAB",
      unitsPerPack: 10,
      content: "Morphine Sulphate",
      strength: "10 MG",
      hsn: "30044990",
      gstRate: 5,
      schedule: "X",
      rack: "X-LOCK",
      reorderLevel: 10,
      xs: "0",
      active: true,
    },
    {
      id: "p8",
      name: "AZITHRAL 500 TAB",
      manufacturer: "ALEMBIC",
      pack: "5 TAB",
      unit: "TAB",
      unitsPerPack: 5,
      content: "Azithromycin",
      strength: "500 MG",
      hsn: "30042064",
      gstRate: 5,
      schedule: "H",
      rack: "B-09",
      reorderLevel: 25,
      xs: "0",
      active: true,
    },
    {
      id: "p9",
      name: "LOX 2% INJ 30ML",
      manufacturer: "NEON LABS",
      pack: "1 VIAL",
      unit: "INJ",
      unitsPerPack: 1,
      content: "Lignocaine",
      strength: "2% W/V 30ML",
      hsn: "30049099",
      gstRate: 5,
      schedule: "H",
      rack: "S-01",
      reorderLevel: 10,
      xs: "0",
      active: true,
    },
    {
      id: "p10",
      name: "ROPIN 0.75 INJ 20ML",
      manufacturer: "NEON LABS",
      pack: "1 AMP",
      unit: "INJ",
      unitsPerPack: 1,
      content: "Ropivacaine",
      strength: "0.75% 20ML",
      hsn: "30049099",
      gstRate: 5,
      schedule: "H",
      rack: "S-02",
      reorderLevel: 5,
      xs: "0",
      active: true,
    },
    {
      id: "p11",
      name: "ROPIN 0.2% INJ 20ML",
      manufacturer: "NEON LABS",
      pack: "1 AMP",
      unit: "INJ",
      unitsPerPack: 1,
      content: "Ropivacaine",
      strength: "0.2% 20ML",
      hsn: "30049099",
      gstRate: 5,
      schedule: "H",
      rack: "S-02",
      reorderLevel: 5,
      xs: "0",
      active: true,
    },
    {
      id: "p12",
      name: "EPIDURAL KIT 18G",
      manufacturer: "ROMA / EPIDUREL",
      pack: "1 KIT",
      unit: "PCS",
      unitsPerPack: 1,
      content: "Epidural Anaesthesia Kit",
      strength: "18G",
      hsn: "90183990",
      gstRate: 5,
      schedule: "none",
      rack: "S-06",
      reorderLevel: 3,
      xs: "0",
      active: true,
    },
    {
      id: "p13",
      name: "ATIVAN 1MG TAB",
      manufacturer: "PFIZER",
      pack: "30 TAB",
      unit: "TAB",
      unitsPerPack: 30,
      content: "Lorazepam",
      strength: "1 MG",
      hsn: "30049099",
      gstRate: 5,
      schedule: "H1",
      rack: "H1-04",
      reorderLevel: 30,
      xs: "0",
      active: true,
    },
    {
      id: "p14",
      name: "VOLINI GEL 75G",
      manufacturer: "SUN PHARMA",
      pack: "1 TUBE",
      unit: "PCS",
      unitsPerPack: 1,
      content: "Diclofenac Diethylamine",
      strength: "75 G",
      hsn: "30049099",
      gstRate: 18,
      schedule: "none",
      rack: "C-08",
      reorderLevel: 12,
      xs: "0",
      active: true,
    },
  ];

  // Batches ordered FEFO per product; includes expired and <90 days batches
  const batches = [
    { id: "b1", productId: "p1", batchNo: "DL2508", expiry: "09/26", mrpPerPackPaise: 3200, costPerUnitPaise: 145, qtyUnits: 30 }, // EXPIRED
    { id: "b2", productId: "p1", batchNo: "DL2602", expiry: "02/27", mrpPerPackPaise: 3350, costPerUnitPaise: 152, qtyUnits: 75 }, // <90d amber warning
    { id: "b3", productId: "p1", batchNo: "DL2611", expiry: "11/28", mrpPerPackPaise: 3500, costPerUnitPaise: 160, qtyUnits: 165 },
    { id: "b4", productId: "p2", batchNo: "PN441A", expiry: "05/28", mrpPerPackPaise: 15500, costPerUnitPaise: 740, qtyUnits: 108 }, // "7 strips, 3 tab"
    { id: "b5", productId: "p3", batchNo: "PT908", expiry: "08/28", mrpPerPackPaise: 11800, costPerUnitPaise: 510, qtyUnits: 90 },
    { id: "b6", productId: "p4", batchNo: "AG8812", expiry: "02/27", mrpPerPackPaise: 20400, costPerUnitPaise: 1480, qtyUnits: 34 }, // <90d warning
    { id: "b7", productId: "p4", batchNo: "AG9104", expiry: "09/28", mrpPerPackPaise: 21000, costPerUnitPaise: 1510, qtyUnits: 80 },
    { id: "b8", productId: "p5", batchNo: "MK204", expiry: "07/28", mrpPerPackPaise: 17500, costPerUnitPaise: 1120, qtyUnits: 60 },
    { id: "b9", productId: "p6", batchNo: "AX019", expiry: "10/27", mrpPerPackPaise: 10500, costPerUnitPaise: 727.27, qtyUnits: 110 }, // Exact Section 9 test case!
    { id: "b10", productId: "p7", batchNo: "MP104", expiry: "04/28", mrpPerPackPaise: 14326, costPerUnitPaise: 1010, qtyUnits: 20 },
    { id: "b11", productId: "p8", batchNo: "AZ552", expiry: "10/26", mrpPerPackPaise: 11900, costPerUnitPaise: 1650, qtyUnits: 10 }, // EXPIRED
    { id: "b12", productId: "p8", batchNo: "AZ890", expiry: "12/27", mrpPerPackPaise: 13200, costPerUnitPaise: 1840, qtyUnits: 45 },
    { id: "b13", productId: "p9", batchNo: "LX409", expiry: "08/28", mrpPerPackPaise: 3800, costPerUnitPaise: 2600, qtyUnits: 14 },
    { id: "b14", productId: "p10", batchNo: "RP751", expiry: "06/28", mrpPerPackPaise: 21500, costPerUnitPaise: 16400, qtyUnits: 4 },
    { id: "b15", productId: "p11", batchNo: "RP209", expiry: "06/28", mrpPerPackPaise: 14500, costPerUnitPaise: 10500, qtyUnits: 6 },
    { id: "b16", productId: "p12", batchNo: "EP18G2", expiry: "01/29", mrpPerPackPaise: 225000, costPerUnitPaise: 160000, qtyUnits: 2 },
    { id: "b17", productId: "p13", batchNo: "AT901", expiry: "03/28", mrpPerPackPaise: 16500, costPerUnitPaise: 390, qtyUnits: 60 },
    { id: "b18", productId: "p14", batchNo: "VL750", expiry: "01/27", mrpPerPackPaise: 24500, costPerUnitPaise: 15800, qtyUnits: 8 }, // <90d & low stock
  ];

  const vendors = [
    {
      id: "v1",
      name: "Harkut Surgicals",
      address: "184 Budhwar Peth, Pune",
      phone: "9823011223",
      gstin: "27AAACH4412M1Z2",
      drugLicenceNo: "MH-PZ2-119044",
      state: "Maharashtra",
      area: "Budhwar Peth",
    },
    {
      id: "v2",
      name: "Sahyadri Pharma Distributors",
      address: "Plot 19, Market Yard, Pune",
      phone: "9850122334",
      gstin: "27AABCS8821K1Z8",
      drugLicenceNo: "MH-PZ2-104218",
      state: "Maharashtra",
      area: "Market Yard",
    },
    {
      id: "v3",
      name: "MedPlus Gujarat Wholesale",
      address: "SG Highway, Ahmedabad",
      phone: "9898044556",
      gstin: "24AAACM9011B1Z4",
      drugLicenceNo: "GJ-AHM-771209",
      state: "Gujarat",
      area: "Ahmedabad (IGST)",
    },
  ];

  // Note two distinct patients named AARADHYA per Section 7.2
  const customers = [
    { id: "c_cash", code: "C", name: "CASH", phone: "", address: "Walk-in Counter" },
    { id: "c1", code: "C101", name: "AARADHYA", phone: "9822110044", address: "42 Karve Nagar, Pune" },
    { id: "c2", code: "C102", name: "AARADHYA", phone: "9765432109", address: "18 Kothrud Depot, Pune" },
    { id: "c3", code: "C103", name: "Suresh Deshpande", phone: "9823456780", address: "712 Shaniwar Peth, Pune" },
    { id: "c4", code: "C104", name: "Meenakshi Joshi", phone: "9890112233", address: "11 Prabhat Road, Pune" },
  ];

  const doctors = [
    { id: "d1", name: "Dr. Anand Gokhale", address: "Deenanath Clinic, Erandwane, Pune", phone: "9822011122", regNo: "MMC-2011-04819" },
    { id: "d2", name: "Dr. Priya Bhosale", address: "Sahyadri Care, Deccan, Pune", phone: "9823044556", regNo: "MMC-2015-09122" },
    { id: "d3", name: "Dr. Vikram Sathe", address: "Sathe Ortho Centre, Tilak Rd, Pune", phone: "9850099887", regNo: "MMC-2009-02310" },
  ];

  const sales = [
    {
      id: "s1",
      no: "SL/26-27/0038",
      fy: "2026-27",
      date: "2026-12-27",
      time: "11:15",
      type: "Credit",
      customerId: "c1",
      customerName: "AARADHYA",
      customerPhone: "9822110044",
      customerAddress: "42 Karve Nagar, Pune",
      doctorId: "d1",
      doctorName: "Dr. Anand Gokhale",
      doctorAddress: "Deenanath Clinic, Erandwane, Pune",
      lines: [
        {
          productId: "p6",
          batchId: "b9",
          name: "ALPRAX 0.5 TAB",
          pack: "15 TAB",
          batchNo: "AX019",
          expiry: "10/27",
          qtyUnits: 15,
          freeUnits: 0,
          unit: "TAB",
          mrpPerPackPaise: 10500,
          discPct: 10,
          billDiscSharePaise: 0,
          gstRate: 5,
          taxablePaise: 9000,
          cgstPaise: 225,
          sgstPaise: 225,
          netPaise: 9450,
          costAmountPaise: 7273,
          schedule: "H1",
        },
        {
          productId: "p4",
          batchId: "b6",
          name: "AUGMENTIN 625 DUO",
          pack: "10 TAB",
          batchNo: "AG8812",
          expiry: "02/27",
          qtyUnits: 10,
          freeUnits: 0,
          unit: "TAB",
          mrpPerPackPaise: 20400,
          discPct: 0,
          billDiscSharePaise: 0,
          gstRate: 5,
          taxablePaise: 19429,
          cgstPaise: 486,
          sgstPaise: 485,
          netPaise: 20400,
          costAmountPaise: 14800,
          schedule: "H",
        },
      ],
      billDiscPaise: 0,
      grossPaise: 30900,
      discountPaise: 1050,
      taxablePaise: 28429,
      gstPaise: 1421,
      netPaise: 29850,
      costPaise: 22073,
      paidPaise: 15000,
      returnedPaise: 0,
      cancelled: false,
      version: 1,
    },
    {
      id: "s2",
      no: "SL/26-27/0039",
      fy: "2026-27",
      date: "2026-12-28",
      time: "16:40",
      type: "Credit",
      customerId: "c2",
      customerName: "AARADHYA",
      customerPhone: "9765432109",
      customerAddress: "18 Kothrud Depot, Pune",
      doctorId: "d2",
      doctorName: "Dr. Priya Bhosale",
      doctorAddress: "Sahyadri Care, Deccan, Pune",
      lines: [
        {
          productId: "p2",
          batchId: "b4",
          name: "PAN 40 TAB",
          pack: "15 TAB",
          batchNo: "PN441A",
          expiry: "05/28",
          qtyUnits: 30,
          freeUnits: 0,
          unit: "TAB",
          mrpPerPackPaise: 15500,
          discPct: 5,
          billDiscSharePaise: 0,
          gstRate: 5,
          taxablePaise: 28048,
          cgstPaise: 701,
          sgstPaise: 701,
          netPaise: 29450,
          costAmountPaise: 22200,
          schedule: "none",
        },
      ],
      billDiscPaise: 0,
      grossPaise: 31000,
      discountPaise: 1550,
      taxablePaise: 28048,
      gstPaise: 1402,
      netPaise: 29450,
      costPaise: 22200,
      paidPaise: 0,
      returnedPaise: 0,
      cancelled: false,
      version: 1,
    },
    {
      id: "s3",
      no: "SL/26-27/0040",
      fy: "2026-27",
      date: "2026-12-29",
      time: "19:05",
      type: "Cash",
      customerId: "c_cash",
      customerName: "CASH",
      customerPhone: "",
      customerAddress: "Walk-in Counter",
      doctorId: "",
      doctorName: "",
      doctorAddress: "",
      lines: [
        {
          productId: "p1",
          batchId: "b2",
          name: "DOLO 650 TAB",
          pack: "15 TAB",
          batchNo: "DL2602",
          expiry: "02/27",
          qtyUnits: 30,
          freeUnits: 0,
          unit: "TAB",
          mrpPerPackPaise: 3350,
          discPct: 0,
          billDiscSharePaise: 0,
          gstRate: 5,
          taxablePaise: 6381,
          cgstPaise: 160,
          sgstPaise: 159,
          netPaise: 6700,
          costAmountPaise: 3040,
          schedule: "none",
        },
      ],
      billDiscPaise: 0,
      grossPaise: 6700,
      discountPaise: 0,
      taxablePaise: 6381,
      gstPaise: 319,
      netPaise: 6700,
      costPaise: 3040,
      paidPaise: 6700,
      returnedPaise: 0,
      cancelled: false,
      version: 1,
    },
    {
      id: "s4",
      no: "SL/26-27/0041",
      fy: "2026-27",
      date: TODAY,
      time: "10:18",
      type: "Cash",
      customerId: "c3",
      customerName: "Suresh Deshpande",
      customerPhone: "9823456780",
      customerAddress: "712 Shaniwar Peth, Pune",
      doctorId: "d3",
      doctorName: "Dr. Vikram Sathe",
      doctorAddress: "Sathe Ortho Centre, Tilak Rd, Pune",
      lines: [
        {
          productId: "p12",
          batchId: "b16",
          name: "EPIDURAL KIT 18G",
          pack: "1 KIT",
          batchNo: "EP18G2",
          expiry: "01/29",
          qtyUnits: 1,
          freeUnits: 0,
          unit: "PCS",
          mrpPerPackPaise: 225000,
          discPct: 5,
          billDiscSharePaise: 0,
          gstRate: 5,
          taxablePaise: 203571,
          cgstPaise: 5090,
          sgstPaise: 5089,
          netPaise: 213750,
          costAmountPaise: 160000,
          schedule: "none",
        },
        {
          productId: "p9",
          batchId: "b13",
          name: "LOX 2% INJ 30ML",
          pack: "1 VIAL",
          batchNo: "LX409",
          expiry: "08/28",
          qtyUnits: 2,
          freeUnits: 0,
          unit: "INJ",
          mrpPerPackPaise: 3800,
          discPct: 0,
          billDiscSharePaise: 0,
          gstRate: 5,
          taxablePaise: 7238,
          cgstPaise: 181,
          sgstPaise: 181,
          netPaise: 7600,
          costAmountPaise: 5200,
          schedule: "H",
        },
      ],
      billDiscPaise: 0,
      grossPaise: 232600,
      discountPaise: 11250,
      taxablePaise: 210809,
      gstPaise: 10541,
      netPaise: 221350,
      costPaise: 165200,
      paidPaise: 221350,
      returnedPaise: 0,
      cancelled: false,
      version: 1,
    },
    {
      id: "s5",
      no: "SL/26-27/0042",
      fy: "2026-27",
      date: TODAY,
      time: "12:42",
      type: "Credit",
      customerId: "c1",
      customerName: "AARADHYA",
      customerPhone: "9822110044",
      customerAddress: "42 Karve Nagar, Pune",
      doctorId: "d1",
      doctorName: "Dr. Anand Gokhale",
      doctorAddress: "Deenanath Clinic, Erandwane, Pune",
      lines: [
        {
          productId: "p13",
          batchId: "b17",
          name: "ATIVAN 1MG TAB",
          pack: "30 TAB",
          batchNo: "AT901",
          expiry: "03/28",
          qtyUnits: 15,
          freeUnits: 0,
          unit: "TAB",
          mrpPerPackPaise: 16500,
          discPct: 0,
          billDiscSharePaise: 0,
          gstRate: 5,
          taxablePaise: 7857,
          cgstPaise: 197,
          sgstPaise: 196,
          netPaise: 8250,
          costAmountPaise: 5850,
          schedule: "H1",
        },
        {
          productId: "p14",
          batchId: "b18",
          name: "VOLINI GEL 75G",
          pack: "1 TUBE",
          batchNo: "VL750",
          expiry: "01/27",
          qtyUnits: 2,
          freeUnits: 0,
          unit: "PCS",
          mrpPerPackPaise: 24500,
          discPct: 0,
          billDiscSharePaise: 0,
          gstRate: 18,
          taxablePaise: 41525,
          cgstPaise: 3738,
          sgstPaise: 3737,
          netPaise: 49000,
          costAmountPaise: 31600,
          schedule: "none",
        },
      ],
      billDiscPaise: 0,
      grossPaise: 57250,
      discountPaise: 0,
      taxablePaise: 49382,
      gstPaise: 7868,
      netPaise: 57250,
      costPaise: 37450,
      paidPaise: 0,
      returnedPaise: 0,
      cancelled: false,
      version: 1,
    },
    {
      id: "s6",
      no: "SL/26-27/0043",
      fy: "2026-27",
      date: TODAY,
      time: "15:10",
      type: "Cash",
      customerId: "c_cash",
      customerName: "CASH",
      customerPhone: "",
      customerAddress: "Walk-in Counter",
      doctorId: "",
      doctorName: "",
      doctorAddress: "",
      lines: [
        {
          productId: "p8",
          batchId: "b12",
          name: "AZITHRAL 500 TAB",
          pack: "5 TAB",
          batchNo: "AZ890",
          expiry: "12/27",
          qtyUnits: 10,
          freeUnits: 0,
          unit: "TAB",
          mrpPerPackPaise: 13200,
          discPct: 10,
          billDiscSharePaise: 0,
          gstRate: 5,
          taxablePaise: 22629,
          cgstPaise: 566,
          sgstPaise: 565,
          netPaise: 23760,
          costAmountPaise: 18400,
          schedule: "H",
        },
      ],
      billDiscPaise: 0,
      grossPaise: 26400,
      discountPaise: 2640,
      taxablePaise: 22629,
      gstPaise: 1131,
      netPaise: 23760,
      costPaise: 18400,
      paidPaise: 23760,
      returnedPaise: 0,
      cancelled: false,
      version: 1,
    },
  ];

  // Includes exact Section 4/9 Harkut Surgicals I 4707 purchase bill (₹1,990.00)
  const purchases = [
    {
      id: "pur1",
      no: "PR/26-27/0016",
      fy: "2026-27",
      date: "2026-12-26",
      vendorId: "v1",
      vendorName: "Harkut Surgicals",
      vendorState: "Maharashtra",
      supplierBillNo: "I 4707",
      supplierBillDate: "2026-12-26",
      type: "Credit",
      lines: [
        { productId: "p9", name: "LOX 2% INJ 30ML", pkg: "1 VIAL", mfg: "NEON LABS", batch: "LX409", hsn: "30049099", exp: "08/28", discPct: 0, qtyPacks: 1, freePacks: 0, unit: "INJ", mrpPaise: 3800, ratePaise: 2600, gstRate: 5, amountPaise: 2600 },
        { productId: "p10", name: "ROPIN 0.75 INJ 20ML", pkg: "1 AMP", mfg: "NEON LABS", batch: "RP751", hsn: "30049099", exp: "06/28", discPct: 0, qtyPacks: 1, freePacks: 0, unit: "INJ", mrpPaise: 21500, ratePaise: 16400, gstRate: 5, amountPaise: 16400 },
        { productId: "p11", name: "ROPIN 0.2% INJ 20ML", pkg: "1 AMP", mfg: "NEON LABS", batch: "RP209", hsn: "30049099", exp: "06/28", discPct: 0, qtyPacks: 1, freePacks: 0, unit: "INJ", mrpPaise: 14500, ratePaise: 10500, gstRate: 5, amountPaise: 10500 },
        { productId: "p12", name: "EPIDURAL KIT 18G", pkg: "1 KIT", mfg: "EPIDUREL", batch: "EP18G2", hsn: "90183990", exp: "01/29", discPct: 0, qtyPacks: 1, freePacks: 0, unit: "PCS", mrpPaise: 225000, ratePaise: 160000, gstRate: 5, amountPaise: 160000 },
      ],
      taxablePaise: 189500,
      cgstPaise: 4738,
      sgstPaise: 4738,
      igstPaise: 0,
      roundOffPaise: 24,
      netPaise: 199000,
      printedNetPaise: 199000,
      paidPaise: 100000,
      returnedPaise: 0,
      note: "Supplied bill acceptance match (I 4707)",
      cancelled: false,
      version: 1,
    },
    {
      id: "pur2",
      no: "PR/26-27/0017",
      fy: "2026-27",
      date: TODAY,
      vendorId: "v2",
      vendorName: "Sahyadri Pharma Distributors",
      vendorState: "Maharashtra",
      supplierBillNo: "SP-9914",
      supplierBillDate: TODAY,
      type: "Cash",
      lines: [
        { productId: "p1", name: "DOLO 650 TAB", pkg: "15 TAB", mfg: "MICRO LABS", batch: "DL2611", hsn: "30049099", exp: "11/28", discPct: 0, qtyPacks: 10, freePacks: 1, unit: "TAB", mrpPaise: 3500, ratePaise: 2400, gstRate: 5, amountPaise: 24000 },
      ],
      taxablePaise: 24000,
      cgstPaise: 600,
      sgstPaise: 600,
      igstPaise: 0,
      roundOffPaise: 0,
      netPaise: 25200,
      printedNetPaise: 25200,
      paidPaise: 25200,
      returnedPaise: 0,
      note: "Counter cash purchase",
      cancelled: false,
      version: 1,
    },
  ];

  const saleReturns = [
    {
      id: "sr1",
      no: "SR/26-27/0004",
      date: "2026-12-28",
      originalId: "s1",
      originalNo: "SL/26-27/0038",
      billType: "Credit",
      partyName: "AARADHYA",
      lines: [
        { productId: "p4", name: "AUGMENTIN 625 DUO", batchNo: "AG8812", qtyUnits: 2, amountPaise: 4080, expiredUnsaleable: false },
      ],
      totalPaise: 4080,
    },
  ];

  // Adjust s1 returnedPaise so balance matches exactly
  sales[0].returnedPaise = 4080;

  const purchaseReturns = [];

  const moneyEntries = [
    { id: "m1", date: "2026-12-28", kind: "receipt", partyId: "c1", partyName: "AARADHYA (9822110044)", amountPaise: 15000, note: "Part payment against SL/26-27/0038", allocations: [{ billNo: "SL/26-27/0038", amountPaise: 15000 }] },
    { id: "m2", date: TODAY, kind: "receipt", partyId: "c4", partyName: "Meenakshi Joshi", amountPaise: 50000, note: "Old credit clearance", allocations: [] },
    { id: "m3", date: TODAY, kind: "payment", partyId: "v1", partyName: "Harkut Surgicals", amountPaise: 100000, note: "Part paid I 4707", allocations: [{ billNo: "PR/26-27/0016", amountPaise: 100000 }] },
    { id: "m4", date: TODAY, kind: "expense", partyId: "", partyName: "Courier & Ice Pack", amountPaise: 18000, note: "Cold chain delivery charges", allocations: [] },
    { id: "m5", date: TODAY, kind: "cashIn", partyId: "", partyName: "Owner Petty Cash Top-up", amountPaise: 200000, note: "Change notes added to counter", allocations: [] },
  ];

  const cashDays = [
    { date: "2026-12-29", openingPaise: 1500000, closingPaise: 1506700, countedCashPaise: 1506700, note: "Balanced" },
    { date: TODAY, openingPaise: 1506700, countedCashPaise: 1730000, note: "Afternoon counter count" },
  ];

  const stockMovements = [
    { id: "sm1", date: "2026-12-26", productId: "p9", batchId: "b13", batchNo: "LX409", type: "Purchase", refNo: "PR/26-27/0016", partyName: "Harkut Surgicals", dmRef: "DM-4707", inUnits: 16, outUnits: 0, amountPaise: 41600 },
    { id: "sm2", date: "2026-12-26", productId: "p12", batchId: "b16", batchNo: "EP18G2", type: "Purchase", refNo: "PR/26-27/0016", partyName: "Harkut Surgicals", dmRef: "DM-4707", inUnits: 3, outUnits: 0, amountPaise: 480000 },
    { id: "sm3", date: "2026-12-27", productId: "p6", batchId: "b9", batchNo: "AX019", type: "Sale", refNo: "SL/26-27/0038", partyName: "AARADHYA", dmRef: "", inUnits: 0, outUnits: 15, amountPaise: 9450 },
    { id: "sm4", date: "2026-12-28", productId: "p4", batchId: "b6", batchNo: "AG8812", type: "Sale Return", refNo: "SR/26-27/0004", partyName: "AARADHYA", dmRef: "", inUnits: 2, outUnits: 0, amountPaise: 4080 },
    { id: "sm5", date: TODAY, productId: "p12", batchId: "b16", batchNo: "EP18G2", type: "Sale", refNo: "SL/26-27/0041", partyName: "Suresh Deshpande", dmRef: "", inUnits: 0, outUnits: 1, amountPaise: 213750 },
    { id: "sm6", date: TODAY, productId: "p9", batchId: "b13", batchNo: "LX409", type: "Sale", refNo: "SL/26-27/0041", partyName: "Suresh Deshpande", dmRef: "", inUnits: 0, outUnits: 2, amountPaise: 7600 },
    { id: "sm7", date: TODAY, productId: "p1", batchId: "b3", batchNo: "DL2611", type: "Purchase", refNo: "PR/26-27/0017", partyName: "Sahyadri Pharma Distributors", dmRef: "DM-9914", inUnits: 165, outUnits: 0, amountPaise: 25200 },
  ];

  // Historical 30-day illustrative series for Dashboard & MIS Profit chart
  const dailyTrendSeries = [
    { date: "2026-12-01", salesPaise: 1420000, costPaise: 1090000 },
    { date: "2026-12-03", salesPaise: 1680000, costPaise: 1270000 },
    { date: "2026-12-05", salesPaise: 1510000, costPaise: 1140000 },
    { date: "2026-12-07", salesPaise: 1890000, costPaise: 1430000 },
    { date: "2026-12-09", salesPaise: 1740000, costPaise: 1310000 },
    { date: "2026-12-11", salesPaise: 2180000, costPaise: 1640000 },
    { date: "2026-12-13", salesPaise: 1920000, costPaise: 1450000 },
    { date: "2026-12-15", salesPaise: 2450000, costPaise: 1840000 },
    { date: "2026-12-17", salesPaise: 2110000, costPaise: 1600000 },
    { date: "2026-12-19", salesPaise: 2630000, costPaise: 1980000 },
    { date: "2026-12-21", salesPaise: 1980000, costPaise: 1500000 },
    { date: "2026-12-23", salesPaise: 2890000, costPaise: 2160000 },
    { date: "2026-12-25", salesPaise: 2240000, costPaise: 1710000 },
    { date: "2026-12-27", salesPaise: 2510000, costPaise: 1890000 },
    { date: "2026-12-28", salesPaise: 1830000, costPaise: 1390000 },
    { date: "2026-12-29", salesPaise: 2190000, costPaise: 1650000 },
    { date: TODAY, salesPaise: 302360, costPaise: 221050 }, // Matches today's bills ₹3,023.60!
  ];

  const auditLogs = [
    { user: "owner.kulkarni", time: "2026-12-30 10:19 IST", action: "CREATE", entity: "Sale", entityId: "SL/26-27/0041", before: "-", after: "Net ₹2,213.50 (Cash)" },
    { user: "staff.sneha", time: "2026-12-30 12:42 IST", action: "CREATE", entity: "Sale", entityId: "SL/26-27/0042", before: "-", after: "Net ₹572.50 (Credit · AARADHYA)" },
  ];

  return {
    TODAY,
    roundHalfUp,
    paiseToINR,
    paiseToPlain,
    formatDateDisplay,
    formatQtyUnits,
    expiryEndDate,
    daysUntilExpiry,
    getBillStatus,
    splitBillDiscount,
    settings,
    users,
    products,
    batches,
    vendors,
    customers,
    doctors,
    sales,
    purchases,
    saleReturns,
    purchaseReturns,
    moneyEntries,
    cashDays,
    stockMovements,
    dailyTrendSeries,
    auditLogs,
  };
})();
