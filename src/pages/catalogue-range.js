// Applies server-rendered range bounds via CSSOM so strict CSP (no inline style attributes) is preserved.
for (const field of document.querySelectorAll(".range-field")) {
	const { min, max, lo, hi } = field.dataset;
	if (min !== undefined) field.style.setProperty("--min", min);
	if (max !== undefined) field.style.setProperty("--max", max);
	if (lo !== undefined) field.style.setProperty("--lo", lo);
	if (hi !== undefined) field.style.setProperty("--hi", hi);
	field.classList.add("range-field--ready");
}
