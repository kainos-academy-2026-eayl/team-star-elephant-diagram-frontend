import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { NO_STORE_CACHE_CONTROL } from "../middleware/cacheControl";
import { withCsrfBody, withCsrfCookie } from "./testHelpers";

function cookiesFrom(res: request.Response): string[] {
	const raw = res.headers["set-cookie"];
	if (Array.isArray(raw)) return raw;
	return typeof raw === "string" ? [raw] : [];
}

describe("admin Entra SSO (frontend)", () => {
	it("renders SSO sign-in on /admin/login without local username/password fields", async () => {
		const res = await request(createApp()).get("/admin/login");

		expect(res.status).toBe(200);
		expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		expect(res.text).toContain('action="/admin/sso/start"');
		expect(res.text).toContain("Sign in with Microsoft SSO");
		expect(res.text).not.toContain('type="password"');
		expect(res.text).not.toContain('name="password"');
	});

	it("starts SSO with a __Host- state cookie, same-origin transition page, and supports PUBLIC_ORIGIN differing from Host", async () => {
		const fetchApi = vi.fn<typeof fetch>().mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					authorizationUrl:
						"https://login.microsoftonline.com/tenant/oauth2/v2.0/authorize?state=s1",
					stateToken: "v1.iv.tag.payload",
					expiresIn: 600,
				}),
				{ status: 200 },
			),
		);
		const app = createApp({
			apiBaseUrl: "http://backend:4000",
			publicOrigin: "https://shop.example",
			fetch: fetchApi,
		});

		const res = await request(app)
			.post("/admin/sso/start")
			.set("Host", "frontend.internal:3000")
			.set("Origin", "https://shop.example")
			.set("Cookie", withCsrfCookie())
			.type("form")
			.send(withCsrfBody({ returnTo: "/admin/inventory" }));

		expect(res.status).toBe(200);
		expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		expect(res.text).toContain(
			'content="0;url=https://login.microsoftonline.com/tenant/oauth2/v2.0/authorize?state=s1"',
		);
		const stateCookie = cookiesFrom(res).find((c) =>
			c.startsWith("__Host-adminSsoState=v1.iv.tag.payload"),
		);
		expect(stateCookie).toBeDefined();
		expect(stateCookie).toContain("HttpOnly");
		expect(stateCookie).toContain("Secure");
		expect(stateCookie).toContain("SameSite=Lax");
		expect(stateCookie).toContain("Path=/");
		expect(stateCookie).not.toContain("Domain=");
		expect(JSON.parse(String(fetchApi.mock.calls[0]?.[1]?.body))).toEqual({
			redirectUri: "https://shop.example/admin/sso/callback",
			returnTo: "/admin/inventory",
		});
	});

	it("denies access and shows an MFA error when callback returns mfa_required", async () => {
		const fetchApi = vi.fn<typeof fetch>().mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					error: "Multi-factor authentication is required for staff sign-in.",
					reason: "mfa_required",
				}),
				{ status: 403 },
			),
		);
		const app = createApp({
			apiBaseUrl: "http://backend:4000",
			fetch: fetchApi,
		});

		const res = await request(app)
			.get("/admin/sso/callback?code=c1&state=s1")
			.set("Cookie", "__Host-adminSsoState=v1.iv.tag.payload");

		expect(res.status).toBe(303);
		expect(res.headers.location).toBe("/admin/login?reason=mfa_required");
		const cookies = cookiesFrom(res);
		expect(cookies.some((c) => c.startsWith("accessToken="))).toBe(false);
		expect(cookies.some((c) => c.startsWith("__Host-adminSsoState=;"))).toBe(
			true,
		);

		const loginPage = await request(app).get(
			"/admin/login?reason=mfa_required",
		);
		expect(loginPage.status).toBe(200);
		expect(loginPage.text).toContain(
			"Multi-factor authentication is required for staff sign-in.",
		);
	});

	it("shows unmapped account message when Entra identity is not provisioned", async () => {
		const app = createApp();
		const res = await request(app).get("/admin/login?reason=unmapped");
		expect(res.status).toBe(200);
		expect(res.text).toContain(
			"Your company account is not provisioned for staff access.",
		);
	});
});
