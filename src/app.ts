import express, { type Express } from "express";
import nunjucks from "nunjucks";
import { BackendApi } from "./backendApi";
import { AdminController } from "./controllers/adminController";
import { AuthController } from "./controllers/authController";
import { BasketController } from "./controllers/basketController";
import { CheckoutController } from "./controllers/checkoutController";
import { InventoryController } from "./controllers/inventoryController";
import { PageController } from "./controllers/pageController";
import { PaymentGatewayController } from "./controllers/paymentGatewayController";
import { ProductController } from "./controllers/productController";
import { ProfileController } from "./controllers/profileController";
import {
	NO_STORE_CACHE_CONTROL,
	STATIC_ASSET_MAX_AGE,
	STATIC_IMAGE_MAX_AGE,
	setStaticPageCacheControl,
} from "./middleware/cacheControl";
import { CSRF_FIELD, csrfProtection } from "./middleware/csrfProtection";
import {
	createSubmissionToken,
	preventDuplicateSubmissions,
	SUBMISSION_FIELD,
} from "./middleware/duplicateSubmission";
import { securityHeaders } from "./middleware/securityHeaders";
import { createAdminRoutes } from "./routes/adminRoutes";
import { createAuthRoutes } from "./routes/authRoutes";
import { createBasketRoutes } from "./routes/basketRoutes";
import { createCheckoutRoutes } from "./routes/checkoutRoutes";
import { createInventoryRoutes } from "./routes/inventoryRoutes";
import { createPageRoutes } from "./routes/pageRoutes";
import { createPaymentGatewayRoutes } from "./routes/paymentGatewayRoutes";
import { createProductRoutes } from "./routes/productRoutes";
import { createProfileRoutes } from "./routes/profileRoutes";
import { AdminService } from "./services/adminService";
import { AuthService } from "./services/authService";
import { BasketService } from "./services/basketService";
import { CheckoutService } from "./services/checkoutService";
import { InventoryService } from "./services/inventoryService";
import { PaymentGatewayService } from "./services/paymentGatewayService";
import { ProductService } from "./services/productService";
import { ProfileService } from "./services/profileService";
import { SessionService } from "./services/sessionService";
import { menuCategories } from "./siteMenu";

export function createApp({
	apiBaseUrl = process.env.API_BASE_URL ?? "http://localhost:3001",
	trustedProxy = process.env.TRUSTED_PROXY,
	publicOrigin = process.env.PUBLIC_ORIGIN,
	fetch: fetchApi = fetch,
}: {
	apiBaseUrl?: string;
	trustedProxy?: string;
	publicOrigin?: string;
	fetch?: typeof fetch;
} = {}): Express {
	const app = express();
	app.disable("x-powered-by");
	if (trustedProxy) {
		app.set("trust proxy", trustedProxy);
	}
	app.use(securityHeaders);
	const api = new BackendApi(apiBaseUrl, fetchApi);
	const sessions = new SessionService(api);
	const authController = new AuthController(
		new AuthService(api),
		sessions,
		publicOrigin,
	);
	const adminService = new AdminService(sessions);
	const adminController = new AdminController(adminService);
	const inventoryController = new InventoryController(
		new InventoryService(sessions),
		adminService,
	);
	const basketController = new BasketController(
		new BasketService(api),
		sessions,
	);
	const pageController = new PageController(sessions);
	const productService = new ProductService(api);
	const productController = new ProductController(productService, sessions);
	const checkoutController = new CheckoutController(
		new CheckoutService(),
		sessions,
	);
	const paymentGatewayController = new PaymentGatewayController(
		new PaymentGatewayService(),
		sessions,
	);
	const profileController = new ProfileController(new ProfileService(sessions));

	const templates = nunjucks.configure("src/pages", {
		autoescape: true,
		express: app,
	});
	templates.addGlobal("csrfField", CSRF_FIELD);
	templates.addGlobal("submissionToken", createSubmissionToken);
	templates.addGlobal("submissionField", SUBMISSION_FIELD);
	templates.addGlobal("menuCategories", menuCategories);

	app.set("view engine", "njk");

	app.use(
		express.static("src/pages", {
			maxAge: STATIC_ASSET_MAX_AGE,
			setHeaders: setStaticPageCacheControl,
		}),
	);
	app.use(express.static("src/styles", { maxAge: STATIC_ASSET_MAX_AGE }));
	app.use(express.static("src/assets", { maxAge: STATIC_IMAGE_MAX_AGE }));
	app.use(express.json({ limit: "100kb" }));
	app.use(express.urlencoded({ extended: false, limit: "100kb" }));
	app.use(csrfProtection({ publicOrigin }));
	app.use("/admin", preventDuplicateSubmissions());

	app.use(createPageRoutes(pageController));
	app.use(createAdminRoutes(adminController));
	app.use(createInventoryRoutes(inventoryController));
	app.use(createAuthRoutes(authController));
	app.use(createBasketRoutes(basketController));
	app.use(createProductRoutes(productController));
	app.use(createCheckoutRoutes(checkoutController));
	app.use(createPaymentGatewayRoutes(paymentGatewayController));
	app.use(createProfileRoutes(profileController));

	// Handle unmatched routes before Express's finalhandler, which overwrites CSP with "default-src 'none'".
	app.use((_req, res) => {
		res
			.status(404)
			.set("Cache-Control", NO_STORE_CACHE_CONTROL)
			.type("text/plain")
			.send("Not Found");
	});

	return app;
}
