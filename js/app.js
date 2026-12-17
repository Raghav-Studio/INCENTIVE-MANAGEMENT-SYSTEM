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

  if (error || !scheme) {
    alert("Scheme save error: " + (error?.message || "Unknown error"));
    return;
  }

  const discMinRaw = document.getElementById("rule-disc-min").value;
  const discMaxRaw = document.getElementById("rule-disc-max").value;
  const accMinRaw = document.getElementById("rule-acc-min").value;

  await sb.from("scheme_rules").insert({
    scheme_id: scheme.id,
    model_pattern: document.getElementById("rule-model").value.trim().toUpperCase(),
    discount_min: discMinRaw === "" ? 0 : Number(discMinRaw),
    discount_max: discMaxRaw === "" ? null : Number(discMaxRaw),
    min_accessories: accMinRaw === "" ? null : Number(accMinRaw),
    incentive_amount: Number(document.getElementById("rule-amount").value),
    incentive_mode: "per_vehicle",
    priority: 1
  });

  e.target.reset();
  document.getElementById("srm-share").value = 70;
  document.getElementById("rm-share").value = 30;
  document.getElementById("rule-disc-min").value = 0;
  refreshDashboard();
});
