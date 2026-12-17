function normalizeHeader(h) {
  return String(h || "").trim().toUpperCase().replace(/\s+/g, " ");
}

function parseExcelDate(val) {
  if (!val) return null;
  if (val instanceof Date && !isNaN(val)) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === "number") {
    const d = XLSX.SSF.parse_date_code(val);
    if (d && d.y && d.m && d.d) {
      return `${String(d.y).padStart(4, "0")}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
    }
  }
  const parsed = new Date(val);
  return isNaN(parsed) ? null : parsed.toISOString().slice(0, 10);
}

function mapExcelRows(rawRows) {
  return rawRows.map((row, idx) => {
    const cleaned = {};
    Object.keys(row).forEach((k) => {
      cleaned[normalizeHeader(k)] = row[k];
    });

    const saleDate = parseExcelDate(cleaned["INV DATE"]);
    const invoiceNo = String(cleaned["INV. NO."] || cleaned["INV NO"] || "").trim();
    const chassisNo = String(cleaned["CHASSIS NUMBER"] || cleaned["CHASSIS NO"] || "").trim();
    const customerRaw = String(cleaned["CUSTOMER NAME"] || cleaned["CUSTOMER  NAME"] || "").trim();
    const vehModelRaw = String(cleaned["VEH.MODEL"] || cleaned["VEH MODEL"] || "").trim();
    const discount = Number(cleaned["SPECIAL DISCOUNT"] ?? 0);
    const accessories = Number(cleaned["ACCESSORIES"] ?? 0);
    const rmRaw = String(cleaned["RM NAME"] || "").trim();
    const srmRaw = String(cleaned["SRM NAME"] || "").trim();

    const flags = [];
    if (!saleDate) flags.push("Missing INV DATE");
    if (!invoiceNo) flags.push("Missing INV. NO.");
    if (!chassisNo) flags.push("Missing CHASSIS NUMBER");
    if (!vehModelRaw) flags.push("Missing VEH.MODEL");
    if (!rmRaw) flags.push("Missing RM NAME");

    return {
      serial_no: Number(cleaned["S.N."] || idx + 1),
      sale_date: saleDate,
      invoice_no: invoiceNo,
      chassis_no: chassisNo,
      customer_raw: customerRaw,
      customer_name: customerRaw.split("-")[0].trim(),
      veh_model_raw: vehModelRaw,
      model_normalized: vehModelRaw.toUpperCase(),
      special_discount: Number.isFinite(discount) ? discount : 0,
      accessories_amount: Number.isFinite(accessories) ? accessories : 0,
      rm_raw: rmRaw || null,
      srm_raw: srmRaw || null,
      sale_status: flags.length ? "flagged" : "active",
      flag_reason: flags.join("; ") || null
    };
  });
}
