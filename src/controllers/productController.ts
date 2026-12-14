import type { Request, Response } from "express";
import { BackendApiError } from "../backendApi";
import {
	buildCatalogueView,
	CATALOGUE_TITLE,
	parseFilters,
} from "../catalogueFilters";
import {
	applyPublicPageCacheControl,
	NO_STORE_CACHE_CONTROL,
	PUBLIC_PAGE_CACHE_CONTROL,
	PUBLIC_REVALIDATE_CACHE_CONTROL,
} from "../middleware/cacheControl";
import type { ProductService } from "../services/productService";
import type { SessionService } from "../services/sessionService";
import { getCartCount } from "./cartCount";

const BASKET_MESSAGES: Record<string, { type: "error"; text: string }> = {
	invalid: { type: "error", text: "Please choose a valid quantity." },
	limit: {
		type: "error",
		text: "Your basket already holds the maximum quantity of this product.",
	},
	notfound: { type: "error", text: "This product is no longer available." },
	unavailable: {
		type: "error",
		text: "Your basket is temporarily unavailable. Please try again.",
	},
};

export const isValidProductId = (value: unknown): value is string =>
	typeof value === "string" &&
	/^[1-9]\d*$/.test(value) &&
	Number.isSafeInteger(Number(value));

export class ProductController {
	constructor(
		private readonly productService: ProductService,
		private readonly sessions: SessionService,
	) {}

	async getProduct(
		req: Request<{ productId: string }>,
		res: Response,
	): Promise<void> {
		const { productId } = req.params;
		// Started up front so the basket lookup overlaps the product request; it never rejects.
		const cartCount = getCartCount(this.sessions, req, res);
		if (!isValidProductId(productId)) {
			const count = await cartCount;
			res.set("Cache-Control", NO_STORE_CACHE_CONTROL);
			res.status(400).render("product_expanded", {
				error: "Invalid product ID.",
				cartCount: count,
			});
			return;
		}

		try {
			const product = await this.productService.getProduct(Number(productId));
			if (product.productId !== Number(productId)) {
				throw new Error("Backend returned a different product");
			}
			const status =
				typeof req.query.basket === "string" ? req.query.basket : "";
			const count = await cartCount;
			applyPublicPageCacheControl(res, PUBLIC_REVALIDATE_CACHE_CONTROL);
			res.render("product_expanded", {
				product,
				basketMessage: BASKET_MESSAGES[status],
				cartCount: count,
			});
		} catch (error) {
			const count = await cartCount;
			res.set("Cache-Control", NO_STORE_CACHE_CONTROL);
			if (error instanceof BackendApiError && error.status === 404) {
				res.status(404).render("product_expanded", { cartCount: count });
				return;
			}
			res.status(503).render("product_expanded", {
				error: "Product is temporarily unavailable. Please try again.",
				cartCount: count,
			});
		}
	}

	async getProducts(req: Request, res: Response): Promise<void> {
		const filters = parseFilters(req.query);
		// Started up front so the basket lookup overlaps the product request; it never rejects.
		const cartCount = getCartCount(this.sessions, req, res);
		try {
			const products = await this.productService.getProducts();
			const count = await cartCount;
			applyPublicPageCacheControl(res, PUBLIC_PAGE_CACHE_CONTROL);
			res.render("product_catalogue", {
				...buildCatalogueView(products, filters),
				cartCount: count,
			});
		} catch {
			const count = await cartCount;
			res.set("Cache-Control", NO_STORE_CACHE_CONTROL);
			res.status(503).render("product_catalogue", {
				error: "Products are temporarily unavailable. Please try again.",
				query: filters.query,
				title: CATALOGUE_TITLE,
				cartCount: count,
			});
		}
	}
}
