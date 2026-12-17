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
  const discount = Number(sale.special_discount || 0);
  const accessories = Number(sale.accessories_amount || 0);

  const matchedRule = rules.find((r) => {
    const patternMatch = modelUpper.includes(String(r.model_pattern || "").toUpperCase().trim());
    const minOk = r.discount_min == null || discount >= Number(r.discount_min);
    const maxOk = r.discount_max == null || discount <= Number(r.discount_max);
    const accOk = r.min_accessories == null || accessories >= Number(r.min_accessories);
    return patternMatch && minOk && maxOk && accOk;
  });

  if (!matchedRule) {
    return {
      eligible: false,
      amount: 0,
      reason: `No matching rule for model="${modelUpper}", discount=${discount}`
    };
  }

  return {
    eligible: true,
    amount: Number(matchedRule.incentive_amount),
    reason: `Matched rule "${matchedRule.model_pattern}" (disc=${discount}) -> ₹${matchedRule.incentive_amount}`
  };
}
