export function getVariationIssue(options) {
  const names = new Set();
  for (const option of options) {
    if (!option.type) return "Choose a variation type for each row.";
    const name = String(option.name || "").trim();
    if (!name) return "Enter a name for each custom variation type.";
    const key = name.toLowerCase();
    if (names.has(key)) return `Variation type "${name}" is duplicated.`;
    names.add(key);
    if (!option.values?.length) return `Add at least one value for ${name}.`;

    const values = new Set();
    for (const value of option.values) {
      const label = String(value.label || value.value || "").trim();
      if (!label) return `Remove the empty value from ${name}.`;
      const valueKey = label.toLowerCase();
      if (values.has(valueKey)) return `Duplicate ${name} value "${label}".`;
      values.add(valueKey);
    }
  }
  return "";
}

export function cartesianVariants(options) {
  if (!options.length || getVariationIssue(options)) return [];
  return options.reduce(
    (rows, option) => rows.flatMap((row) =>
      option.values.map((value) => ({
        ...row,
        [option.name.trim().toLowerCase()]: String(value.value || value.label).trim()
      }))
    ),
    [{}]
  );
}
