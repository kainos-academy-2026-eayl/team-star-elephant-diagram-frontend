import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { withCsrfBody, withCsrfCookie } from "../tests/testHelpers";
import {
	NO_STORE_CACHE_CONTROL,
	STATIC_IMAGE_CACHE_CONTROL,
} from "./cacheControl";

const sampleProduct = {
	productId: 7,
	name: "Green tea",
	category: "Food & Drink",
	description: "Fresh tea",
	price: 12.99,
	imageURL: "",
	images: [],
	inventory: [{ quantity: 10 }],
};

const sampleBasket = {
	items: [
		{ productId: 7, productName: "Green tea", quantity: 2, unitPrice: 12.99 },
	],
	subtotal: 25.98,
};

function createBackendFetch(overrides?: (url: string) => Response | undefined) {
	return vi.fn<typeof fetch>(async (input) => {
		const url = String(input);
		const overridden = overrides?.(url);
		if (overridden) return overridden;
		if (url.endsWith("/products")) {
			return new Response(JSON.stringify([sampleProduct]), { status: 200 });
		}
		if (url.endsWith("/products/7")) {
			return new Response(JSON.stringify(sampleProduct), { status: 200 });
		}
		if (url.endsWith("/basket")) {
			return new Response(JSON.stringify(sampleBasket), { status: 200 });
		}
		return new Response(JSON.stringify({ error: "Not found" }), {
			status: 404,
		});
	});
}

describe("cacheControl policy", () => {
	describe("HTML storefront pages", () => {
		it.each(["/", "/products", "/products/7"] as const)(
			"disables caching for anonymous first visits to %s (when issuing a CSRF cookie)",
			async (path) => {
				const app = createApp({
					apiBaseUrl: "http://backend.test",
					fetch: createBackendFetch(),
				});

				const res = await request(app).get(path);

				expect(res.status).toBe(200);
				expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
			},
		);

		it.each(["/", "/products", "/products/7"] as const)(
			"disables caching for anonymous repeat visits to %s (with an existing CSRF cookie)",
			async (path) => {
				const app = createApp({
					apiBaseUrl: "http://backend.test",
					fetch: createBackendFetch(),
				});

				const res = await request(app)
					.get(path)
					.set("Cookie", withCsrfCookie());

				expect(res.status).toBe(200);
				expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
			},
		);

		it.each(["/", "/products", "/products/7"] as const)(
			"disables caching for authenticated visits to %s",
			async (path) => {
				const app = createApp({
					apiBaseUrl: "http://backend.test",
					fetch: createBackendFetch(),
				});

				const res = await request(app)
					.get(path)
					.set("Cookie", withCsrfCookie("accessToken=access-one"));

				expect(res.status).toBe(200);
				expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
			},
		);

		it("keeps no-store on / when an access cookie is expired", async () => {
			const app = createApp({
				apiBaseUrl: "http://backend.test",
				fetch: createBackendFetch((url) =>
					url.endsWith("/basket")
						? new Response(JSON.stringify({ error: "Expired" }), {
								status: 401,
							})
						: undefined,
				),
			});

			const res = await request(app)
				.get("/")
				.set("Cookie", withCsrfCookie("accessToken=expired-token"));

			expect(res.status).toBe(200);
			expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		});

		it.each([
			["/products/invalid", 400, undefined],
			[
				"/products/7",
				404,
				(url: string) =>
					url.endsWith("/products/7")
						? new Response(JSON.stringify({ error: "Not found" }), {
								status: 404,
							})
						: undefined,
			],
			[
				"/products",
				503,
				(url: string) =>
					url.endsWith("/products")
						? new Response("{}", { status: 503 })
						: undefined,
			],
		] as const)(
			"does not cache error responses (%s -> %i)",
			async (path, status, override) => {
				const app = createApp({
					apiBaseUrl: "http://backend.test",
					fetch: createBackendFetch(override),
				});

				const res = await request(app).get(path);

				expect(res.status).toBe(status);
				expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
			},
		);
	});

	describe("static assets", () => {
		it.each([
			["/site.css", "public, max-age=3600"],
			["/home.css", "public, max-age=3600"],
			["/payment-gateway.js", "public, max-age=3600"],
			["/catalogue-range.js", "public, max-age=3600"],
			["/images/home/logo.png", STATIC_IMAGE_CACHE_CONTROL],
			["/images/home/home-living.png", STATIC_IMAGE_CACHE_CONTROL],
			["/images/Logo-mug-front.png", STATIC_IMAGE_CACHE_CONTROL],
			["/images/Logo-totebag-front.jpg", STATIC_IMAGE_CACHE_CONTROL],
		] as const)("sets Cache-Control on %s to %s", async (path, expected) => {
			const app = createApp({
				apiBaseUrl: "http://backend.test",
				fetch: createBackendFetch(),
			});

			const res = await request(app).get(path);

			expect(res.status).toBe(200);
			expect(res.headers["cache-control"]).toBe(expected);
			expect(res.headers["set-cookie"]).toBeUndefined();
		});
	});

	describe("sensitive routes, health and 404 fallback", () => {
		it.each([
			["get", "/login", 200],
			["get", "/admin/login", 200],
			["get", "/register", 200],
			["get", "/forgot-password", 200],
			["get", "/reset-password", 400],
			["get", "/basket", 401],
			["get", "/profile", 303],
			["get", "/checkout", 401],
			["get", "/payment_gateway", 401],
			["get", "/admin", 303],
			["get", "/admin/inventory", 303],
			["get", "/health", 200],
			["get", "/robots.txt", 404],
			["get", "/sitemap.xml", 404],
		] as const)(
			"%s %s (%i) sets no-store Cache-Control",
			async (method, path, expectedStatus) => {
				const app = createApp({
					apiBaseUrl: "http://backend.test",
					fetch: createBackendFetch(),
				});

				const res = await request(app)[method](path);

				expect(res.status).toBe(expectedStatus);
				expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
			},
		);

		it("sets no-store on failed POST /register validation responses", async () => {
			const app = createApp({
				apiBaseUrl: "http://backend.test",
				fetch: createBackendFetch(),
			});

			const res = await request(app)
				.post("/register")
				.set("Cookie", withCsrfCookie())
				.type("form")
				.send(
					withCsrfBody({
						forename: "Ada",
						surname: "Lovelace",
						email: "ada@example.com",
						password: "password123",
						confirmPassword: "different-password",
					}),
				);

			expect(res.status).toBe(400);
			expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		});

		it("sets no-store on failed POST /payment_gateway validation responses", async () => {
			const app = createApp({
				apiBaseUrl: "http://backend.test",
				fetch: createBackendFetch(),
			});

			const res = await request(app)
				.post("/payment_gateway")
				.set("Cookie", withCsrfCookie())
				.type("form")
				.send(withCsrfBody());

			expect(res.status).toBe(400);
			expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		});
	});
});
