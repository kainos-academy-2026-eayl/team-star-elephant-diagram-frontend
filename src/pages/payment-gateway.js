const addressButtons = document.querySelectorAll("[data-address-option]");
const newAddressForm = document.getElementById("newAddressForm");
const useExistingInput = document.getElementById("useExistingAddress");
const fullNameInput = document.getElementById("fullname");
const addressLine1Input = document.getElementById("address1");
const addressLine2Input = document.getElementById("address2");
const cityInput = document.getElementById("city");
const postcodeInput = document.getElementById("postcode");

if (
	addressButtons.length > 0 &&
	newAddressForm &&
	useExistingInput &&
	fullNameInput &&
	addressLine1Input &&
	addressLine2Input &&
	cityInput &&
	postcodeInput
) {
	const requiredInputs = [
		fullNameInput,
		addressLine1Input,
		cityInput,
		postcodeInput,
	];

	const applyAddressOption = (option, { clearNewAddress = false } = {}) => {
		const useSaved = option !== "new";

		for (const btn of addressButtons) {
			const isSelected =
				btn.getAttribute("data-address-option") ===
				(useSaved ? "saved" : "new");
			btn.classList.toggle("active", isSelected);
			btn.setAttribute("aria-pressed", String(isSelected));
		}

		useExistingInput.value = useSaved ? "true" : "false";
		newAddressForm.classList.toggle("active", !useSaved);

		for (const input of requiredInputs) {
			if (useSaved) {
				input.removeAttribute("required");
			} else {
				input.setAttribute("required", "");
			}
		}

		if (useSaved && clearNewAddress) {
			fullNameInput.value = "";
			addressLine1Input.value = "";
			addressLine2Input.value = "";
			cityInput.value = "";
			postcodeInput.value = "";
		}
	};

	const syncFromFormState = () => {
		applyAddressOption(useExistingInput.value === "false" ? "new" : "saved");
	};

	for (const button of addressButtons) {
		button.addEventListener("click", (e) => {
			e.preventDefault();
			applyAddressOption(button.getAttribute("data-address-option"), {
				clearNewAddress: true,
			});
		});
	}

	syncFromFormState();
	window.addEventListener("pageshow", syncFromFormState);
}
