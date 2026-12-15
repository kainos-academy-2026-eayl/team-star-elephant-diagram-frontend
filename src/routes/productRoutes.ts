import { Router } from "express";
import type { ProductController } from "../controllers/productController";
import { noStore } from "../middleware/cacheControl";

export function createProductRoutes(
	productController: ProductController,
): Router {
	const router = Router();

	router.use("/products", noStore);
	router.get("/products", (req, res) =>
		productController.getProducts(req, res),
	);
	router.get("/products/:productId", (req, res) =>
		productController.getProduct(req, res),
	);

	return router;
}
