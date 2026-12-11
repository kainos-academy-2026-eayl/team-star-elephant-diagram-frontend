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
	for (const button of addressButtons) {
		button.addEventListener("click", (e) => {
			e.preventDefault();

			const option = button.getAttribute("data-address-option");

			for (const btn of addressButtons) {
				btn.classList.remove("active");
			}
			button.classList.add("active");

			if (option === "saved") {
				useExistingInput.value = "true";
				newAddressForm.classList.remove("active");

				fullNameInput.removeAttribute("required");
				addressLine1Input.removeAttribute("required");
				cityInput.removeAttribute("required");
				postcodeInput.removeAttribute("required");

				fullNameInput.value = "";
				addressLine1Input.value = "";
				addressLine2Input.value = "";
				cityInput.value = "";
				postcodeInput.value = "";
			} else {
				useExistingInput.value = "false";
				newAddressForm.classList.add("active");

				fullNameInput.setAttribute("required", "");
				addressLine1Input.setAttribute("required", "");
				cityInput.setAttribute("required", "");
				postcodeInput.setAttribute("required", "");
			}
		});
	}
}
