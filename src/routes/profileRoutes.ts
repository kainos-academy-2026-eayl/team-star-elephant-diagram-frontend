import { Router } from "express";
import type { ProfileController } from "../controllers/profileController";
import { noStore } from "../middleware/cacheControl";

export function createProfileRoutes(
	profileController: ProfileController,
): Router {
	const router = Router();

	router.use("/profile", noStore);
	router.get("/profile", (req, res) => profileController.getProfile(req, res));

	return router;
}
