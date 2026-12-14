import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import {
	CONTENT_SECURITY_POLICY,
	PERMISSIONS_POLICY,
	STRICT_TRANSPORT_SECURITY,
} from "./securityHeaders";

describe("securityHeaders middleware", () => {
	const app = createApp({
		apiBaseUrl: "http://backend.test",
		fetch: async () => new Response(JSON.stringify([]), { status: 200 }),
	});

	it("sets strict CSP and anti-clickjacking headers on HTML responses", async () => {
		const res = await request(app).get("/login");

		expect(res.status).toBe(200);
		expect(res.headers["content-security-policy"]).toBe(
			CONTENT_SECURITY_POLICY,
		);
		expect(res.headers["permissions-policy"]).toBe(PERMISSIONS_POLICY);
		expect(res.headers["strict-transport-security"]).toBe(
			STRICT_TRANSPORT_SECURITY,
		);
		expect(res.headers["x-frame-options"]).toBe("DENY");
		expect(res.headers["x-content-type-options"]).toBe("nosniff");
		expect(res.headers["referrer-policy"]).toBe(
			"strict-origin-when-cross-origin",
		);
		expect(res.headers["x-powered-by"]).toBeUndefined();
	});

	it("defines directives without default-src fallback and avoids unsafe directives", () => {
		const directives = new Map(
			CONTENT_SECURITY_POLICY.split(";").map((entry) => {
				const [name, ...values] = entry.trim().split(/\s+/);
				return [name, values.join(" ")];
			}),
		);

		expect(directives.get("default-src")).toBe("'self'");
		expect(directives.get("script-src")).toBe("'self'");
		expect(directives.get("style-src")).toBe("'self'");
		expect(directives.get("object-src")).toBe("'none'");
		expect(directives.get("base-uri")).toBe("'self'");
		expect(directives.get("form-action")).toBe("'self'");
		expect(directives.get("frame-ancestors")).toBe("'none'");
		expect(CONTENT_SECURITY_POLICY).not.toContain("unsafe-inline");
		expect(CONTENT_SECURITY_POLICY).not.toContain("unsafe-eval");
	});

	it("disables browser features not used by the frontend", () => {
		expect(PERMISSIONS_POLICY.split(", ")).toEqual([
			"camera=()",
			"microphone=()",
			"geolocation=()",
			"payment=()",
			"usb=()",
		]);
	});

	it("applies security headers to static assets and 404 responses", async () => {
		const [staticRes, notFoundRes] = await Promise.all([
			request(app).get("/styles.css"),
			request(app).get("/does-not-exist"),
		]);

		expect(staticRes.status).toBe(200);
		expect(staticRes.headers["content-security-policy"]).toBe(
			CONTENT_SECURITY_POLICY,
		);
		expect(staticRes.headers["permissions-policy"]).toBe(PERMISSIONS_POLICY);
		expect(staticRes.headers["strict-transport-security"]).toBe(
			STRICT_TRANSPORT_SECURITY,
		);
		expect(staticRes.headers["x-frame-options"]).toBe("DENY");

		expect(notFoundRes.status).toBe(404);
		expect(notFoundRes.headers["content-security-policy"]).toBe(
			CONTENT_SECURITY_POLICY,
		);
		expect(notFoundRes.headers["permissions-policy"]).toBe(PERMISSIONS_POLICY);
		expect(notFoundRes.headers["strict-transport-security"]).toBe(
			STRICT_TRANSPORT_SECURITY,
		);
		expect(notFoundRes.headers["x-frame-options"]).toBe("DENY");
	});

	it("serves extracted payment and catalogue assets without inline scripts or styles", async () => {
		const [paymentPage, paymentCss, paymentJs, catalogueRangeJs] =
			await Promise.all([
				request(app).get("/payment_gateway"),
				request(app).get("/payment.css"),
				request(app).get("/payment-gateway.js"),
				request(app).get("/catalogue-range.js"),
			]);

		expect(paymentPage.status).toBe(401);
		expect(paymentPage.headers["content-security-policy"]).toBe(
			CONTENT_SECURITY_POLICY,
		);
		expect(paymentPage.headers["permissions-policy"]).toBe(PERMISSIONS_POLICY);
		expect(paymentPage.text).toContain(
			'<link rel="stylesheet" href="/payment.css" />',
		);
		expect(paymentPage.text).toContain(
			'<script src="/payment-gateway.js" defer></script>',
		);
		expect(paymentPage.text).not.toMatch(/<style\b/i);
		expect(paymentPage.text).not.toMatch(/<script(?![^>]*\bsrc=)/i);
		expect(paymentPage.text).not.toMatch(/\sstyle="/i);

		for (const asset of [paymentCss, paymentJs, catalogueRangeJs]) {
			expect(asset.status).toBe(200);
			expect(asset.headers["content-security-policy"]).toBe(
				CONTENT_SECURITY_POLICY,
			);
			expect(asset.headers["x-frame-options"]).toBe("DENY");
		}
	});
});
