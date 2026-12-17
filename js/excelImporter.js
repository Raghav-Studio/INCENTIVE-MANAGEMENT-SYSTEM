function parseExcelDate(val) {
  if (!val) return null;
  if (val instanceof Date && !isNaN(val)) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === "number") {
    const dt = XLSX.SSF.parse_date_code(val);
    if (dt && dt.y && dt.m && dt.d) {
      return `${String(dt.y).padStart(4, "0")}-${String(dt.m).padStart(2, "0")}-${String(dt.d).padStart(2, "0")}`;
    }
  }
  const str = String(val).trim();
  const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const parsed = new Date(str);
  return isNaN(parsed) ? null : parsed.toISOString().slice(0, 10);
}

function toNum(val) {
  if (val == null || val === "") return 0;
  const n = Number(String(val).replace(/[,₹\s]/g, ""));
  return isNaN(n) ? 0 : n;
}

function normalizeRow(raw, idx) {
  const sn = raw["S.N."] ?? raw["SN"] ?? raw["SR NO"] ?? idx + 1;
  const invDate = parseExcelDate(raw["INV DATE"]); // Strictly INV DATE, never TALLY DATE
  const invoiceNo = String(raw["INV. NO."] ?? raw["INVOICE NO"] ?? "").trim();
  const chassisNo = String(raw["CHASSIS NO"] ?? raw["CHASSIS"] ?? "").trim();
  const modelRaw = String(raw["VEH.MODEL"] ?? raw["MODEL"] ?? "").trim();
  const discount = toNum(raw["SPECIAL DISCOUNT"] ?? raw["DISCOUNT"]);
  const accessories = toNum(raw["ACCESSORIES"] ?? raw["ACCESSORIES AMT"]);
  const rmName = String(raw["RM NAME"] ?? raw["RM"] ?? "").trim();
  const srmName = String(raw["SRM NAME"] ?? raw["SRM"] ?? "").trim();

  const statusText = `${invoiceNo} ${modelRaw} ${rmName} ${srmName}`.toUpperCase();
  let saleStatus = "active";
  if (statusText.includes("CANCEL")) saleStatus = "cancelled";
  else if (statusText.includes("RETURN")) saleStatus = "returned";

  const fuelType = detectFuelType(modelRaw);
  const errors = [];
  if (!invoiceNo) errors.push("Missing INV. NO.");
  if (!invDate) errors.push("Invalid/Missing INV DATE");
  if (!modelRaw) errors.push("Missing VEH.MODEL");

  return {
    sn,
    sale_date: invDate,
    invoice_no: invoiceNo,
    chassis_no: chassisNo || null,
    veh_model_raw: modelRaw,
    model_normalized: modelRaw.toUpperCase(),
    fuel_type: fuelType,
    special_discount: discount,
    accessories_amount: accessories,
    rm_name_raw: rmName || null,
    srm_name_raw: srmName || null,
    sale_status: saleStatus,
    _errors: errors
  };
}

async function readWorkbookSheets(file) {
  const buf = await file.arrayBuffer();
  return XLSX.read(buf, { type: "array", cellDates: true });
}

function extractSheetRows(workbook, sheetName) {
  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
  return rawRows.map((r, i) => normalizeRow(r, i));
}
