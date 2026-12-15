import { Router } from "express";
import type { CheckoutController } from "../controllers/checkoutController";
import { noStore } from "../middleware/cacheControl";

export function createCheckoutRoutes(
	checkoutController: CheckoutController,
): Router {
	const router = Router();

	router.use("/checkout", noStore);
	router.get("/checkout", (req, res) => checkoutController.show(req, res));

	return router;
}
