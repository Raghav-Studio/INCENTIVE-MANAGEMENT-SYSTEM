let workbookRef = null;
let mappedPreviewRows = [];
let currentProfile = null;

function setRoleVisibility(role) {
  document.querySelectorAll(".admin-only").forEach((el) => {
    el.classList.toggle("hidden", role !== "admin");
  });
}

async function refreshDashboard() {
  const { data: sales } = await sb.from("vehicle_sales").select("*").order("sale_date", { ascending: false });
  const { data: calcs } = await sb.from("incentive_calculations").select("*").order("created_at", { ascending: false });
  const { data: schemes } = await sb.from("incentive_schemes").select("*").order("created_at", { ascending: false });

  const activeSales = (sales || []).filter((s) => s.sale_status === "active");
  document.getElementById("kpi-sales").textContent = activeSales.length;

  const srmTotal = (calcs || []).filter((c) => c.beneficiary_role === "srm").reduce((a, b) => a + Number(b.calculated_amount || 0), 0);
  const rmTotal = (calcs || []).filter((c) => c.beneficiary_role === "rm").reduce((a, b) => a + Number(b.calculated_amount || 0), 0);
  document.getElementById("kpi-srm").textContent = `₹${srmTotal.toLocaleString("en-IN")}`;
  document.getElementById("kpi-rm").textContent = `₹${rmTotal.toLocaleString("en-IN")}`;
  document.getElementById("kpi-gross").textContent = `₹${(srmTotal + rmTotal).toLocaleString("en-IN")}`;

  const schemeSelect = document.getElementById("active-scheme-select");
  if (schemeSelect) {
    schemeSelect.innerHTML = (schemes || [])
      .map((sc) => `<option value="${sc.id}">${sc.name} (${sc.start_date} to ${sc.end_date})</option>`)
      .join("");
  }

  const tbody = document.querySelector("#calc-table tbody");
  tbody.innerHTML = (calcs || []).map((c) => `
    <tr>
      <td>${c.created_at ? c.created_at.slice(0, 10) : "-"}</td>
      <td>${c.vehicle_sale_id.slice(0, 8)}</td>
      <td>${c.scheme_id.slice(0, 8)}</td>
      <td>${c.beneficiary_id.slice(0, 8)}</td>
      <td>${c.beneficiary_role.toUpperCase()}</td>
      <td>₹${Number(c.calculated_amount).toLocaleString("en-IN")}</td>
      <td>${c.status}</td>
      <td>${c.explanation || ""}</td>
      <td class="admin-only">
        <button class="btn" onclick="approveCalc('${c.id}')">Approve</button>
      </td>
    </tr>
  `).join("");
  setRoleVisibility(currentProfile?.role);
}

window.approveCalc = async function (id) {
  await sb.from("incentive_calculations").update({
    status: "approved",
    approved_by: currentProfile.id,
    approved_at: new Date().toISOString()
  }).eq("id", id);
  refreshDashboard();
};

document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    document.getElementById("auth-message").textContent = error.message;
    return;
  }
  initSession();
});

document.getElementById("logout-btn").addEventListener("click", async () => {
  await sb.auth.signOut();
  location.reload();
});

document.getElementById("excel-file-input").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const buf = await file.arrayBuffer();
  workbookRef = XLSX.read(buf, { type: "array", cellDates: true });
  const select = document.getElementById("sheet-select");
  select.innerHTML = workbookRef.SheetNames.map((n) => `<option value="${n}">${n}</option>`).join("");
});

document.getElementById("preview-btn").addEventListener("click", () => {
  const sheetName = document.getElementById("sheet-select").value;
  if (!workbookRef || !sheetName) return;
  const rawRows = XLSX.utils.sheet_to_json(workbookRef.Sheets[sheetName], { defval: null });
  mappedPreviewRows = mapExcelRows(rawRows);

  const tbody = document.querySelector("#preview-table tbody");
  tbody.innerHTML = mappedPreviewRows.slice(0, 50).map((r) => `
    <tr>
      <td>${r.serial_no}</td>
      <td>${r.sale_date || "-"}</td>
      <td>${r.invoice_no}</td>
      <td>${r.chassis_no}</td>
      <td>${r.veh_model_raw}</td>
      <td>${r.special_discount}</td>
      <td>${r.accessories_amount}</td>
      <td>${r.rm_raw || "-"}</td>
      <td>${r.srm_raw || "-"}</td>
      <td>${r.flag_reason || r.sale_status}</td>
    </tr>
  `).join("");

  document.getElementById("import-status").textContent =
    `Mapped ${mappedPreviewRows.length} rows using INV DATE (showing first 50 in preview).`;
  document.getElementById("import-btn").disabled = mappedPreviewRows.length === 0;
});

document.getElementById("import-btn").addEventListener("click", async () => {
  if (!mappedPreviewRows.length) return;
  const validToInsert = mappedPreviewRows.filter((r) => r.sale_date && r.invoice_no && r.chassis_no);

  const { data: batch } = await sb.from("import_batches").insert({
    file_name: document.getElementById("excel-file-input").files[0]?.name || "upload.xlsx",
    sheet_name: document.getElementById("sheet-select").value,
    uploaded_by: currentProfile.id,
    total_rows: mappedPreviewRows.length,
    valid_rows: validToInsert.length,
    flagged_rows: mappedPreviewRows.length - validToInsert.length,
    status: "completed"
  }).select().single();

  const rowsWithBatch = validToInsert.map((r) => ({ ...r, import_batch_id: batch?.id || null }));
  const { error } = await sb.from("vehicle_sales").upsert(rowsWithBatch, { onConflict: "invoice_no" });

  document.getElementById("import-status").textContent = error
    ? `Import error: ${error.message}`
    : `Imported/updated ${rowsWithBatch.length} rows successfully.`;
  refreshDashboard();
});

document.getElementById("scheme-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const srmPct = Number(document.getElementById("srm-share").value || 70);
  const rmPct = Number(document.getElementById("rm-share").value || 30);

  const { data: scheme, error } = await sb.from("incentive_schemes").insert({
    name: document.getElementById("scheme-name").value.trim(),
    scheme_type: document.getElementById("scheme-type").value,
    logic_operator: document.getElementById("scheme-logic").value,
    start_date: document.getElementById("scheme-start").value,
    end_date: document.getElementById("scheme-end").value,
    srm_share_pct: srmPct,
    rm_share_pct: rmPct,
    is_active: true,
    created_by: currentProfile.id
  }).select().single();

  if (error || !scheme) return;

  const discMaxRaw = document.getElementById("rule-disc-max").value;
  await sb.from("scheme_rules").insert({
    scheme_id: scheme.id,
    model_pattern: document.getElementById("rule-model").value.trim().toUpperCase(),
    discount_min: 0,
    discount_max: discMaxRaw === "" ? null : Number(discMaxRaw),
    incentive_amount: Number(document.getElementById("rule-amount").value),
    incentive_mode: "per_vehicle",
    priority: 1
  });

  e.target.reset();
  document.getElementById("srm-share").value = 70;
  document.getElementById("rm-share").value = 30;
  refreshDashboard();
});

document.getElementById("run-calc-btn").addEventListener("click", async () => {
  const schemeId = document.getElementById("active-scheme-select").value;
  if (!schemeId) return;

  const { data: scheme } = await sb.from("incentive_schemes").select("*").eq("id", schemeId).single();
  const { data: rules } = await sb.from("scheme_rules").select("*").eq("scheme_id", schemeId);
  const { data: sales } = await sb.from("vehicle_sales").select("*");

  const rowsToUpsert = [];
  (sales || []).forEach((sale) => {
    const res = evaluateSaleForScheme(sale, scheme, rules || []);
    if (!res.eligible) return;

    if (sale.srm_id) {
      rowsToUpsert.push({
        scheme_id: scheme.id,
        vehicle_sale_id: sale.id,
        beneficiary_id: sale.srm_id,
        beneficiary_role: "srm",
        gross_incentive: res.amount,
        share_pct: scheme.srm_share_pct,
        calculated_amount: Number(((res.amount * Number(scheme.srm_share_pct)) / 100).toFixed(2)),
        status: "provisional",
        explanation: res.reason
      });
    }
    if (sale.rm_id) {
      rowsToUpsert.push({
        scheme_id: scheme.id,
        vehicle_sale_id: sale.id,
        beneficiary_id: sale.rm_id,
        beneficiary_role: "rm",
        gross_incentive: res.amount,
        share_pct: scheme.rm_share_pct,
        calculated_amount: Number(((res.amount * Number(scheme.rm_share_pct)) / 100).toFixed(2)),
        status: "provisional",
        explanation: res.reason
      });
    }
  });

  if (rowsToUpsert.length) {
    await sb.from("incentive_calculations").upsert(rowsToUpsert, {
      onConflict: "scheme_id,vehicle_sale_id,beneficiary_id,beneficiary_role"
    });
  }
  refreshDashboard();
});

async function initSession() {
  currentProfile = await getCurrentUserProfile();
  if (!currentProfile) {
    document.getElementById("login-view").classList.remove("hidden");
    document.getElementById("app-view").classList.add("hidden");
    return;
  }
  document.getElementById("login-view").classList.add("hidden");
  document.getElementById("app-view").classList.remove("hidden");
  document.getElementById("user-badge").textContent = `${currentProfile.full_name} (${currentProfile.role})`;
  setRoleVisibility(currentProfile.role);
  refreshDashboard();
}

initSession();
