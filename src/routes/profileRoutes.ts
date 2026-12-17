import { Router } from "express";
import type { ProfileController } from "../controllers/profileController";
import { noStore } from "../middleware/cacheControl";
import { createRateLimiter } from "../middleware/rateLimiter";
import { rateLimitMax } from "./rateLimitMax";

export function createProfileRoutes(
	profileController: ProfileController,
): Router {
	const router = Router();
	const mfaRateLimit = createRateLimiter(rateLimitMax(10));

	router.use("/profile", noStore);
	router.get("/profile", (req, res) => profileController.getProfile(req, res));
	router.post("/profile/mfa/setup/totp", mfaRateLimit, (req, res) =>
		profileController.postStartTotpMfa(req, res),
	);
	router.post("/profile/mfa/setup/email", mfaRateLimit, (req, res) =>
		profileController.postStartEmailMfa(req, res),
	);
	router.post("/profile/mfa/setup/verify", mfaRateLimit, (req, res) =>
		profileController.postVerifyMfaSetup(req, res),
	);
	router.post("/profile/mfa/setup/cancel", (req, res) =>
		profileController.postCancelMfaSetup(req, res),
	);
	router.post("/profile/mfa/disable", mfaRateLimit, (req, res) =>
		profileController.postDisableMfa(req, res),
	);

	return router;
}
