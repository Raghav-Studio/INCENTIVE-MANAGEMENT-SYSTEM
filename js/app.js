let currentUser = null;
let currentProfile = null;
let currentWorkbook = null;
let parsedPreviewRows = [];

function formatINR(num) {
  return "₹" + Number(num || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function showAuthScreen() {
  const authView = document.getElementById("auth-view");
  const appView = document.getElementById("app-view");
  if (authView) {
    authView.classList.remove("hidden");
    authView.style.display = "flex";
  }
  if (appView) {
    appView.classList.add("hidden");
    appView.style.display = "none";
  }
}

function showWorkspaceScreen() {
  const authView = document.getElementById("auth-view");
  const appView = document.getElementById("app-view");
  if (authView) {
    authView.classList.add("hidden");
    authView.style.display = "none";
  }
  if (appView) {
    appView.classList.remove("hidden");
    appView.style.display = "flex";
  }
}

function switchTab(tabId) {
  const panels = document.querySelectorAll(".tab-panel");
  const buttons = document.querySelectorAll(".nav-btn");

  const targetPanel = document.getElementById(tabId);
  const isBlocked = !targetPanel || targetPanel.classList.contains("hidden");
  const activeId = isBlocked ? "tab-dashboard" : tabId;

  panels.forEach((panel) => {
    const isMatch = panel.id === activeId;
    panel.classList.toggle("hidden", !isMatch);
    if (!panel.classList.contains("admin-only") || currentProfile?.role === "admin") {
      panel.style.display = isMatch ? "block" : "none";
    } else {
      panel.style.display = "none";
    }
  });

  buttons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === activeId);
  });

  const titleMap = {
    "tab-dashboard": "Overview & Calculations",
    "tab-import": "1. Excel Import (INV DATE)",
    "tab-schemes": "2. Schemes & Rules"
  };
  const titleEl = document.getElementById("page-title");
  if (titleEl) {
    titleEl.textContent = titleMap[activeId] || "Incentive Management System";
  }
}

function setRoleVisibility(role) {
  const isAdmin = role === "admin";
  document.querySelectorAll(".admin-only").forEach((el) => {
    el.classList.toggle("hidden", !isAdmin);
    if (!isAdmin) {
      el.style.display = "none";
    }
  });
  switchTab("tab-dashboard");
}

function getRulePayloadFromForm(schemeId) {
  const discMinRaw = document.getElementById("rule-disc-min")?.value ?? "0";
  const discMaxRaw = document.getElementById("rule-disc-max")?.value ?? "";
  const accMinRaw = document.getElementById("rule-acc-min")?.value ?? "";
  const priorityRaw = document.getElementById("rule-priority")?.value ?? "1";
  const modelVal = (document.getElementById("rule-model")?.value || "").trim().toUpperCase();
  const amountVal = Number(document.getElementById("rule-amount")?.value || 0);

  return {
    scheme_id: schemeId,
    model_pattern: modelVal,
    discount_min: discMinRaw === "" ? 0 : Number(discMinRaw),
    discount_max: discMaxRaw === "" ? null : Number(discMaxRaw),
    min_accessories: accMinRaw === "" ? null : Number(accMinRaw),
    incentive_amount: amountVal,
    incentive_mode: "per_vehicle",
    priority: priorityRaw === "" ? 1 : Number(priorityRaw)
  };
}

async function renderRulesForSelectedScheme() {
  const box = document.getElementById("scheme-rules-box");
  const schemeId = document.getElementById("active-scheme-select")?.value;
  if (!box) return;

  if (!schemeId) {
    box.innerHTML = "";
    return;
  }

  const { data: rules, error } = await sb
    .from("scheme_rules")
    .select("*")
    .eq("scheme_id", schemeId)
    .order("priority", { ascending: true });

  if (error) {
    box.innerHTML = `<p class="error-text">Failed to load rules: ${error.message}</p>`;
    return;
  }

  if (!rules || rules.length === 0) {
    box.innerHTML = `<p class="muted">No rules added yet for the selected scheme.</p>`;
    return;
  }

  box.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Priority</th>
            <th>Model Rule</th>
            <th>Discount Range</th>
            <th>Min Accessories</th>
            <th>Incentive</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          ${rules.map((r) => `
            <tr>
              <td>${r.priority ?? 1}</td>
              <td>${r.model_pattern}</td>
              <td>${r.discount_min ?? 0} to ${r.discount_max == null ? "∞" : r.discount_max}</td>
              <td>${r.min_accessories == null ? "-" : formatINR(r.min_accessories)}</td>
              <td>${formatINR(r.incentive_amount)}</td>
              <td>
                <button type="button" class="btn danger delete-rule-btn" data-id="${r.id}">Delete</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;

  box.querySelectorAll(".delete-rule-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ruleId = btn.getAttribute("data-id");
      const { error: delErr } = await sb.from("scheme_rules").delete().eq("id", ruleId);
      if (delErr) {
        alert("Delete rule error: " + delErr.message);
        return;
      }
      await renderRulesForSelectedScheme();
    });
  });
}

async function refreshDashboard() {
  try {
    const [{ data: sales }, { data: schemes }, { data: calcs }] = await Promise.all([
      sb.from("vehicle_sales").select("*").order("sale_date", { ascending: false }),
      sb.from("incentive_schemes").select("*").order("created_at", { ascending: false }),
      sb.from("incentive_calculations")
        .select("*, vehicle_sales(invoice_no, sale_date, veh_model_raw), profiles(full_name)")
        .order("created_at", { ascending: false })
    ]);

    const activeSales = (sales || []).filter((s) => s.sale_status === "active");
    const salesCountEl = document.getElementById("kpi-sales-count");
    if (salesCountEl) salesCountEl.textContent = activeSales.length;

    const srmTotal = (calcs || [])
      .filter((c) => c.beneficiary_role === "srm")
      .reduce((sum, c) => sum + Number(c.incentive_amount || 0), 0);

    const rmTotal = (calcs || [])
      .filter((c) => c.beneficiary_role === "rm")
      .reduce((sum, c) => sum + Number(c.incentive_amount || 0), 0);

    const grossTotal = srmTotal + rmTotal;

    const grossEl = document.getElementById("kpi-gross-incentive");
    const srmEl = document.getElementById("kpi-srm-share");
    const rmEl = document.getElementById("kpi-rm-share");
    if (grossEl) grossEl.textContent = formatINR(grossTotal);
    if (srmEl) srmEl.textContent = formatINR(srmTotal);
    if (rmEl) rmEl.textContent = formatINR(rmTotal);

    const schemeSelect = document.getElementById("active-scheme-select");
    if (schemeSelect) {
      const prevSelected = schemeSelect.value;
      schemeSelect.innerHTML = (schemes || [])
        .map((s) => `<option value="${s.id}">${s.name} (${s.start_date} to ${s.end_date})</option>`)
        .join("");

      if (prevSelected && [...schemeSelect.options].some((o) => o.value === prevSelected)) {
        schemeSelect.value = prevSelected;
      }
      await renderRulesForSelectedScheme();
    }

    const canApprove = ["admin", "finance", "approver"].includes(currentProfile?.role);
    const calcTbody = document.querySelector("#calc-table tbody");
    if (calcTbody) {
      calcTbody.innerHTML = (calcs || []).map((c) => `
        <tr>
          <td>${c.vehicle_sales?.sale_date || ""}</td>
          <td>${c.vehicle_sales?.invoice_no || ""}</td>
          <td>${c.vehicle_sales?.veh_model_raw || ""}</td>
          <td>${c.profiles?.full_name || c.beneficiary_id}</td>
          <td>${String(c.beneficiary_role || "").toUpperCase()}</td>
          <td>${formatINR(c.incentive_amount)}</td>
          <td>${c.calc_status}</td>
          <td>${c.calc_explanation || ""}</td>
          <td>
            ${canApprove && c.calc_status === "pending"
              ? `<button type="button" class="btn approve-btn" data-id="${c.id}">Approve</button>`
              : ""}
          </td>
        </tr>
      `).join("");

      calcTbody.querySelectorAll(".approve-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.getAttribute("data-id");
          const { error: appErr } = await sb
            .from("incentive_calculations")
            .update({
              calc_status: "approved",
              approved_by: currentUser.id,
              approved_at: new Date().toISOString()
            })
            .eq("id", id);

          if (appErr) {
            alert("Approval failed: " + appErr.message);
            return;
          }
          await refreshDashboard();
        });
      });
    }
  } catch (err) {
    console.error("refreshDashboard error:", err);
  }
}

async function initSession() {
  showAuthScreen();
  try {
    const { user, profile } = await getCurrentUserAndProfile();
    currentUser = user;
    currentProfile = profile;

    if (!user) {
      showAuthScreen();
      return;
    }

    showWorkspaceScreen();
    const badge = document.getElementById("user-badge");
    if (badge) {
      badge.textContent = `${profile?.full_name || user.email} (${profile?.role || "rm"})`;
    }
    setRoleVisibility(profile?.role);
    await refreshDashboard();
  } catch (err) {
    console.error("initSession error:", err);
    showAuthScreen();
  }
}

function bindEvents() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      const tabId = e.currentTarget.dataset.tab;
      if (tabId) switchTab(tabId);
    });
  });

  document.getElementById("login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("login-error");
    if (errEl) errEl.textContent = "";

    const email = document.getElementById("login-email")?.value.trim() || "";
    const password = document.getElementById("login-password")?.value || "";

    if (!window.sb || !sb.auth) {
      if (errEl) errEl.textContent = "Supabase client not initialized. Check js/config.js.";
      return;
    }

    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      if (errEl) errEl.textContent = error.message;
      return;
    }

    await initSession();
  });

  document.getElementById("logout-btn")?.addEventListener("click", async (e) => {
    e.preventDefault();
    try {
      await sb.auth.signOut();
    } catch (err) {
      console.error("Logout error:", err);
    }
    currentUser = null;
    currentProfile = null;
    showAuthScreen();
  });

  document.getElementById("excel-file")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    currentWorkbook = await readWorkbookSheets(file);
    const select = document.getElementById("sheet-select");
    if (select) {
      select.innerHTML = currentWorkbook.SheetNames
        .map((name) => `<option value="${name}">${name}</option>`)
        .join("");
    }
  });

  document.getElementById("preview-btn")?.addEventListener("click", () => {
    const sheetName = document.getElementById("sheet-select")?.value;
    if (!currentWorkbook || !sheetName) return;

    parsedPreviewRows = extractSheetRows(currentWorkbook, sheetName);
    const tbody = document.querySelector("#preview-table tbody");
    if (tbody) {
      tbody.innerHTML = parsedPreviewRows.slice(0, 50).map((r) => `
        <tr>
          <td>${r.sn}</td>
          <td>${r.sale_date || ""}</td>
          <td>${r.invoice_no}</td>
          <td>${r.chassis_no || ""}</td>
          <td>${r.veh_model_raw}</td>
          <td>${r.fuel_type}</td>
          <td>${formatINR(r.special_discount)}</td>
          <td>${formatINR(r.accessories_amount)}</td>
          <td>${r.rm_name_raw || ""}</td>
          <td>${r.srm_name_raw || ""}</td>
          <td>${r._errors.length ? r._errors.join(", ") : r.sale_status}</td>
        </tr>
      `).join("");
    }

    const validRows = parsedPreviewRows.filter((r) => r._errors.length === 0);
    const statusEl = document.getElementById("import-status");
    if (statusEl) {
      statusEl.textContent = `Parsed ${parsedPreviewRows.length} rows (${validRows.length} valid, ${parsedPreviewRows.length - validRows.length} with errors). Showing first 50 rows.`;
    }
    const importBtn = document.getElementById("import-btn");
    if (importBtn) importBtn.disabled = validRows.length === 0;
  });

  document.getElementById("import-btn")?.addEventListener("click", async () => {
    const validRows = parsedPreviewRows
      .filter((r) => r._errors.length === 0)
      .map(({ _errors, fuel_type, ...dbRow }) => ({
        ...dbRow,
        imported_by: currentUser?.id || null
      }));

    if (!validRows.length) return;

    const { error } = await sb
      .from("vehicle_sales")
      .upsert(validRows, { onConflict: "invoice_no" });

    if (error) {
      alert("Import failed: " + error.message);
      return;
    }

    alert(`Imported/updated ${validRows.length} sales rows using INV DATE.`);
    await refreshDashboard();
  });

  document.getElementById("scheme-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const modelVal = (document.getElementById("rule-model")?.value || "").trim();
    if (!modelVal) {
      alert("Please select a model from the dropdown.");
      return;
    }

    const srmPct = Number(document.getElementById("srm-share")?.value || 70);
    const rmPct = Number(document.getElementById("rm-share")?.value || 30);

    const { data: scheme, error } = await sb
      .from("incentive_schemes")
      .insert({
        name: document.getElementById("scheme-name").value.trim(),
        scheme_type: document.getElementById("scheme-type").value,
        logic_operator: document.getElementById("scheme-logic").value,
        start_date: document.getElementById("scheme-start").value,
        end_date: document.getElementById("scheme-end").value,
        srm_share_pct: srmPct,
        rm_share_pct: rmPct,
        is_active: true,
        created_by: currentProfile?.id || null
      })
      .select()
      .single();

    if (error || !scheme) {
      alert("Scheme save error: " + (error?.message || "Unknown error"));
      return;
    }

    const rulePayload = getRulePayloadFromForm(scheme.id);
    const { error: ruleError } = await sb.from("scheme_rules").insert(rulePayload);
    if (ruleError) {
      alert("Rule save error: " + ruleError.message);
      return;
    }

    e.target.reset();
    if (document.getElementById("srm-share")) document.getElementById("srm-share").value = 70;
    if (document.getElementById("rm-share")) document.getElementById("rm-share").value = 30;
    if (document.getElementById("rule-disc-min")) document.getElementById("rule-disc-min").value = 0;
    if (document.getElementById("rule-priority")) document.getElementById("rule-priority").value = 1;

    await refreshDashboard();
    const selectEl = document.getElementById("active-scheme-select");
    if (selectEl) {
      selectEl.value = scheme.id;
      await renderRulesForSelectedScheme();
    }
    switchTab("tab-schemes");
  });

  document.getElementById("add-rule-btn")?.addEventListener("click", async () => {
    const schemeId = document.getElementById("active-scheme-select")?.value;
    const modelVal = (document.getElementById("rule-model")?.value || "").trim();
    const amountVal = document.getElementById("rule-amount")?.value;

    if (!schemeId) {
      alert("Please select a scheme from the dropdown first.");
      return;
    }
    if (!modelVal || amountVal === "") {
      alert("Please select a Model and enter Incentive Amount.");
      return;
    }

    const rulePayload = getRulePayloadFromForm(schemeId);
    const { error } = await sb.from("scheme_rules").insert(rulePayload);
    if (error) {
      alert("Failed to add rule: " + error.message);
      return;
    }

    await renderRulesForSelectedScheme();
    alert("New rule added to selected scheme!");
  });

  document.getElementById("active-scheme-select")?.addEventListener("change", () => {
    renderRulesForSelectedScheme();
  });

  document.getElementById("run-calc-btn")?.addEventListener("click", async () => {
    const schemeId = document.getElementById("active-scheme-select")?.value;
    if (!schemeId) return alert("Select a scheme first.");

    const [{ data: scheme }, { data: rules }, { data: sales }] = await Promise.all([
      sb.from("incentive_schemes").select("*").eq("id", schemeId).single(),
      sb.from("scheme_rules").select("*").eq("scheme_id", schemeId),
      sb.from("vehicle_sales").select("*")
    ]);

    const rowsToInsert = [];
    for (const sale of sales || []) {
      const res = evaluateSaleForScheme(sale, scheme, rules || []);
      if (!res.eligible) continue;

      const srmAmt = +(res.amount * (Number(scheme.srm_share_pct) / 100)).toFixed(2);
      const rmAmt = +(res.amount * (Number(scheme.rm_share_pct) / 100)).toFixed(2);

      if (sale.srm_id && srmAmt > 0) {
        rowsToInsert.push({
          sale_id: sale.id,
          scheme_id: scheme.id,
          beneficiary_id: sale.srm_id,
          beneficiary_role: "srm",
          gross_incentive: res.amount,
          share_pct: scheme.srm_share_pct,
          incentive_amount: srmAmt,
          calc_status: "pending",
          calc_explanation: `${res.reason} | SRM ${scheme.srm_share_pct}%`
        });
      }

      if (sale.rm_id && rmAmt > 0) {
        rowsToInsert.push({
          sale_id: sale.id,
          scheme_id: scheme.id,
          beneficiary_id: sale.rm_id,
          beneficiary_role: "rm",
          gross_incentive: res.amount,
          share_pct: scheme.rm_share_pct,
          incentive_amount: rmAmt,
          calc_status: "pending",
          calc_explanation: `${res.reason} | RM ${scheme.rm_share_pct}%`
        });
      }
    }

    if (rowsToInsert.length) {
      const { error } = await sb
        .from("incentive_calculations")
        .upsert(rowsToInsert, { onConflict: "sale_id,scheme_id,beneficiary_role" });
      if (error) return alert("Calculation save error: " + error.message);
    }

    await refreshDashboard();
    switchTab("tab-dashboard");
  });
}

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  initSession();
});
