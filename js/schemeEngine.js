function detectFuelType(modelStr) {
  const m = String(modelStr || "").toUpperCase();
  if (m.includes("CNG")) return "CNG";
  if (m.includes("TURBO")) return "TURBO";
  return "PETROL";
}

function modelMatchesRule(saleModelRaw, rulePattern) {
  const saleUpper = String(saleModelRaw || "").toUpperCase();
  const saleFuel = detectFuelType(saleUpper);
  const patternUpper = String(rulePattern || "").toUpperCase().trim();

  if (!patternUpper) return false;

  if (patternUpper.includes("CNG") && saleFuel !== "CNG") return false;
  if (patternUpper.includes("TURBO") && saleFuel !== "TURBO") return false;
  if (patternUpper.includes("PETROL") && saleFuel !== "PETROL") return false;

  const baseWords = patternUpper
    .replace(/\b(CNG|TURBO|PETROL)\b/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return baseWords.every((word) => saleUpper.includes(word));
}

function evaluateSaleForScheme(sale, scheme, rules) {
  if (sale.sale_status !== "active") {
    return { eligible: false, amount: 0, reason: `Sale status is ${sale.sale_status}` };
  }
  if (!sale.sale_date || sale.sale_date < scheme.start_date || sale.sale_date > scheme.end_date) {
    return {
      eligible: false,
      amount: 0,
      reason: `INV DATE (${sale.sale_date}) outside scheme range (${scheme.start_date} to ${scheme.end_date})`
    };
  }

  const modelUpper = (sale.model_normalized || sale.veh_model_raw || "").toUpperCase();
  const fuelType = detectFuelType(modelUpper);
  const discount = Number(sale.special_discount || 0);
  const accessories = Number(sale.accessories_amount || 0);
  const logic = scheme.logic_operator || "AND";

  const sortedRules = [...rules].sort((a, b) => (a.priority || 99) - (b.priority || 99));

  const matchedRule = sortedRules.find((r) => {
    if (!modelMatchesRule(modelUpper, r.model_pattern)) return false;

    const minOk = r.discount_min == null || discount >= Number(r.discount_min);
    const maxOk = r.discount_max == null || discount <= Number(r.discount_max);
    const discountOk = minOk && maxOk;

    const accOk = r.min_accessories == null || accessories >= Number(r.min_accessories);

    if (logic === "DISCOUNT_ONLY") return discountOk;
    if (logic === "ACCESSORIES_ONLY") return accOk;
    if (logic === "OR") return discountOk || accOk;
    return discountOk && accOk;
  });

  if (!matchedRule) {
    return {
      eligible: false,
      amount: 0,
      reason: `No rule matched: model="${modelUpper}" [${fuelType}], disc=${discount}, acc=${accessories}, logic=${logic}`
    };
  }

  return {
    eligible: true,
    amount: Number(matchedRule.incentive_amount),
    reason: `Matched "${matchedRule.model_pattern}" [${fuelType}] | disc=${discount}, acc=${accessories}, logic=${logic} -> ₹${matchedRule.incentive_amount}`
  };
}
