import { Router } from "express";
import type { PageController } from "../controllers/pageController";
import { noStore } from "../middleware/cacheControl";

export function createPageRoutes(pageController: PageController): Router {
	const router = Router();

	router.get("/health", noStore, (_req, res) => pageController.health(res));
	router.get("/", noStore, (req, res) => pageController.home(req, res));

	return router;
}
