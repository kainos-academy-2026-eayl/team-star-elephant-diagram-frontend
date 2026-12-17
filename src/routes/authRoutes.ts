import { Router } from "express";
import type { AuthController } from "../controllers/authController";
import { NO_STORE_CACHE_CONTROL, noStore } from "../middleware/cacheControl";
import { createRateLimiter } from "../middleware/rateLimiter";
import { rateLimitMax } from "./rateLimitMax";

export function createAuthRoutes(authController: AuthController): Router {
	const router = Router();
	const authRateLimit = createRateLimiter(rateLimitMax(10));
	const mfaRateLimit = createRateLimiter(rateLimitMax(10));
	const adminSsoRateLimit = createRateLimiter(rateLimitMax(10));
	const passwordResetRateLimit = createRateLimiter(rateLimitMax(10));

	router.use(["/forgot-password", "/reset-password"], (_req, res, next) => {
		res.set({
			"Cache-Control": NO_STORE_CACHE_CONTROL,
			"Referrer-Policy": "no-referrer",
		});
		next();
	});
	router.use(
		["/login", "/login/mfa", "/login/mfa/resend", "/admin/login", "/logout"],
		(req, res, next) => {
			res.set("Cache-Control", NO_STORE_CACHE_CONTROL);
			const origin = req.get("origin");
			const host = req.get("host");
			if (
				req.method === "POST" &&
				origin &&
				origin !== `https://${host}` &&
				origin !== `http://${host}`
			) {
				res.sendStatus(403);
				return;
			}
			next();
		},
	);
	// SSO routes rely on global csrfProtection({ publicOrigin }) rather than a Host-only origin check.
	router.use(["/admin/sso/start", "/admin/sso/callback"], noStore);
	router.use("/register", noStore);
	router.get("/admin/login", (req, res) =>
		authController.getLogin(req, res, true),
	);
	router.post("/admin/sso/start", adminSsoRateLimit, (req, res) =>
		authController.postAdminSsoStart(req, res),
	);
	router.get("/admin/sso/callback", (req, res) =>
		authController.getAdminSsoCallback(req, res),
	);
	router.get("/login", (req, res) => authController.getLogin(req, res));
	router.get("/login/mfa", (req, res) => authController.getMfaVerify(req, res));
	router.get("/register", (_req, res) => authController.getRegister(res));
	router.post("/admin/login", authRateLimit, (req, res) =>
		authController.postLogin(req, res, true),
	);
	router.post("/login", authRateLimit, (req, res) =>
		authController.postLogin(req, res),
	);
	router.post("/login/mfa", mfaRateLimit, (req, res) =>
		authController.postMfaVerify(req, res),
	);
	router.post("/login/mfa/resend", mfaRateLimit, (req, res) =>
		authController.postMfaResend(req, res),
	);
	router.post("/logout", (req, res) => authController.logout(req, res));
	router.post("/register", authRateLimit, (req, res) =>
		authController.postRegister(req, res),
	);
	router.get("/forgot-password", (req, res) =>
		authController.getForgotPassword(req, res),
	);
	router.post("/forgot-password", passwordResetRateLimit, (req, res) =>
		authController.postForgotPassword(req, res),
	);
	router.get("/reset-password", (req, res) =>
		authController.getResetPassword(req, res),
	);
	router.post("/reset-password", passwordResetRateLimit, (req, res) =>
		authController.postResetPassword(req, res),
	);

	return router;
}
