import { Router } from "express";
import type { PaymentGatewayController } from "../controllers/paymentGatewayController";
import { noStore } from "../middleware/cacheControl";

export function createPaymentGatewayRoutes(
	paymentGatewayController: PaymentGatewayController,
): Router {
	const router = Router();

	router.use("/payment_gateway", noStore);
	router.get("/payment_gateway", (req, res) =>
		paymentGatewayController.show(req, res),
	);
	router.post("/payment_gateway", (req, res) =>
		paymentGatewayController.submit(req, res),
	);

	return router;
}
