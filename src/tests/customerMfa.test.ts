import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { NO_STORE_CACHE_CONTROL } from "../middleware/cacheControl";
import { loginResponse, withCsrfBody, withCsrfCookie } from "./testHelpers";

function makePendingJwt(method: "EMAIL" | "TOTP"): string {
	const header = Buffer.from(
		JSON.stringify({ alg: "HS256", typ: "JWT" }),
	).toString("base64url");
	const payload = Buffer.from(
		JSON.stringify({
			kind: "customer_mfa_pending",
			method,
			challengeId: "ch-1",
		}),
	).toString("base64url");
	return `${header}.${payload}.sig`;
}

function cookiesFrom(res: request.Response): string[] {
	const raw = res.headers["set-cookie"];
	if (Array.isArray(raw)) return raw;
	return typeof raw === "string" ? [raw] : [];
}

describe("customer MFA (frontend)", () => {
	it("redirects MFA-enabled login to /login/mfa with restricted cookie and no session tokens", async () => {
		const challengeToken = makePendingJwt("TOTP");
		const fetchApi = vi.fn<typeof fetch>().mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					status: "MfaRequired",
					mfaRequired: true,
					method: "TOTP",
					challengeToken,
					expiresIn: 300,
				}),
				{ status: 200 },
			),
		);
		const app = createApp({
			apiBaseUrl: "http://backend:4000",
			fetch: fetchApi,
		});

		const res = await request(app)
			.post("/login")
			.set("Cookie", withCsrfCookie())
			.type("form")
			.send(
				withCsrfBody({
					email: "ada@example.com",
					password: "correct-horse",
				}),
			);

		expect(res.status).toBe(303);
		expect(res.headers.location).toBe("/login/mfa");
		expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		const setCookies = cookiesFrom(res);
		expect(setCookies.some((c) => c.startsWith("accessToken="))).toBe(false);
		expect(setCookies.some((c) => c.startsWith("refreshToken="))).toBe(false);
		const mfaCookie = setCookies.find((c) => c.startsWith("mfaChallenge="));
		expect(mfaCookie).toBeDefined();
		expect(mfaCookie).toContain("HttpOnly");
		expect(mfaCookie).toContain("Secure");
		expect(mfaCookie).toContain("SameSite=Strict");
		expect(mfaCookie).toContain("Path=/login/mfa");
	});

	it("renders /login/mfa for a pending challenge and redirects to /login without one", async () => {
		const app = createApp({
			apiBaseUrl: "http://backend:4000",
			fetch: vi.fn(),
		});

		const noCookie = await request(app).get("/login/mfa");
		expect(noCookie.status).toBe(303);
		expect(noCookie.headers.location).toBe("/login");

		const emailChallenge = makePendingJwt("EMAIL");
		const withCookie = await request(app)
			.get("/login/mfa")
			.set("Cookie", `mfaChallenge=${emailChallenge}`);
		expect(withCookie.status).toBe(200);
		expect(withCookie.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		expect(withCookie.text).toContain("Verify your sign-in");
		expect(withCookie.text).toContain('action="/login/mfa/resend"');
	});

	it("completes login on valid MFA code, establishes session cookies, and clears mfaChallenge", async () => {
		const challengeToken = makePendingJwt("TOTP");
		const fetchApi = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(loginResponse());
		const app = createApp({
			apiBaseUrl: "http://backend:4000",
			fetch: fetchApi,
		});

		const res = await request(app)
			.post("/login/mfa")
			.set("Cookie", `${withCsrfCookie()}; mfaChallenge=${challengeToken}`)
			.type("form")
			.send(withCsrfBody({ code: "123456" }));

		expect(res.status).toBe(303);
		expect(res.headers.location).toBe("/products");
		const setCookies = cookiesFrom(res);
		expect(setCookies.some((c) => c.startsWith("accessToken=access-one"))).toBe(
			true,
		);
		expect(
			setCookies.some((c) => c.startsWith("refreshToken=refresh-one")),
		).toBe(true);
		expect(setCookies.some((c) => c.startsWith("mfaChallenge=;"))).toBe(true);

		const [url, init] = fetchApi.mock.calls[0] ?? [];
		expect(String(url)).toBe("http://backend:4000/login/mfa/verify");
		expect(JSON.parse(String(init?.body))).toEqual({
			challengeToken,
			code: "123456",
		});
	});

	it("keeps user on /login/mfa for invalid code and redirects to /login?mfaExpired=1 when expired", async () => {
		const challengeToken = makePendingJwt("TOTP");
		const fetchApi = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						error: "Invalid verification code. Please try again.",
						challengeExpired: false,
					}),
					{ status: 401 },
				),
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						error:
							"Too many invalid verification attempts. Please log in again.",
						challengeExpired: true,
					}),
					{ status: 401 },
				),
			);
		const app = createApp({
			apiBaseUrl: "http://backend:4000",
			fetch: fetchApi,
		});

		const wrong = await request(app)
			.post("/login/mfa")
			.set("Cookie", `${withCsrfCookie()}; mfaChallenge=${challengeToken}`)
			.type("form")
			.send(withCsrfBody({ code: "000000" }));
		expect(wrong.status).toBe(401);
		expect(wrong.text).toContain("Invalid verification code.");
		expect(cookiesFrom(wrong).some((c) => c.startsWith("accessToken="))).toBe(
			false,
		);

		const expired = await request(app)
			.post("/login/mfa")
			.set("Cookie", `${withCsrfCookie()}; mfaChallenge=${challengeToken}`)
			.type("form")
			.send(withCsrfBody({ code: "000000" }));
		expect(expired.status).toBe(303);
		expect(expired.headers.location).toBe("/login?mfaExpired=1");
		expect(
			cookiesFrom(expired).some((c) => c.startsWith("mfaChallenge=;")),
		).toBe(true);
	});

	it("resends email MFA login codes and redirects with confirmation", async () => {
		const challengeToken = makePendingJwt("EMAIL");
		const fetchApi = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ status: "sent" }), { status: 200 }),
			);
		const app = createApp({
			apiBaseUrl: "http://backend:4000",
			fetch: fetchApi,
		});

		const res = await request(app)
			.post("/login/mfa/resend")
			.set("Cookie", `${withCsrfCookie()}; mfaChallenge=${challengeToken}`)
			.type("form")
			.send(withCsrfBody({}));

		expect(res.status).toBe(303);
		expect(res.headers.location).toBe("/login/mfa?resent=1");
		expect(String(fetchApi.mock.calls[0]?.[0])).toBe(
			"http://backend:4000/login/mfa/resend",
		);
	});

	it("starts TOTP setup on /profile with CSP-safe SVG QR code and shows recovery codes once on verify", async () => {
		const fetchApi = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						method: "TOTP",
						secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
						otpauthUrl:
							"otpauth://totp/Sedshed:ada%40example.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Sedshed",
						expiresIn: 900,
					}),
					{ status: 200 },
				),
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						status: "enabled",
						method: "TOTP",
						recoveryCodes: ["AAAA-BBBB", "CCCC-DDDD"],
					}),
					{ status: 200 },
				),
			);
		const app = createApp({
			apiBaseUrl: "http://backend:4000",
			fetch: fetchApi,
		});

		const setupRes = await request(app)
			.post("/profile/mfa/setup/totp")
			.set("Cookie", `${withCsrfCookie()}; accessToken=customer-access`)
			.type("form")
			.send(withCsrfBody({}));

		expect(setupRes.status).toBe(200);
		expect(setupRes.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		expect(setupRes.text).toContain("<svg");
		expect(setupRes.text).not.toContain("style=");
		expect(setupRes.text).toContain("JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP");

		const verifyRes = await request(app)
			.post("/profile/mfa/setup/verify")
			.set("Cookie", `${withCsrfCookie()}; accessToken=customer-access`)
			.type("form")
			.send(withCsrfBody({ method: "TOTP", code: "123456" }));

		expect(verifyRes.status).toBe(200);
		expect(verifyRes.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		expect(verifyRes.text).toContain("AAAA-BBBB");
		expect(verifyRes.text).toContain("CCCC-DDDD");
		expect(verifyRes.text).toContain("shown only once");
	});

	it("renders MFA status on /profile and disables MFA with password confirmation", async () => {
		const profile = {
			user: {
				firstName: "Ada",
				lastName: "Lovelace",
				email: "ada@example.com",
				memberSince: "2026-01-01",
			},
			orders: [],
			mfa: {
				enabled: true,
				method: "EMAIL",
				recoveryCodesRemaining: 7,
				emailDeliveryAvailable: true,
			},
		};
		const fetchApi = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(
				new Response(JSON.stringify(profile), { status: 200 }),
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ status: "disabled" }), { status: 200 }),
			);
		const app = createApp({
			apiBaseUrl: "http://backend:4000",
			fetch: fetchApi,
		});

		const profileRes = await request(app)
			.get("/profile")
			.set("Cookie", "accessToken=customer-access");
		expect(profileRes.status).toBe(200);
		expect(profileRes.text).toContain("Two-Factor Authentication (MFA)");
		expect(profileRes.text).toContain("Email code");
		expect(profileRes.text).toContain("7");

		const disableRes = await request(app)
			.post("/profile/mfa/disable")
			.set("Cookie", `${withCsrfCookie()}; accessToken=customer-access`)
			.type("form")
			.send(withCsrfBody({ password: "correct-horse" }));
		expect(disableRes.status).toBe(303);
		expect(disableRes.headers.location).toBe("/profile?mfaDisabled=1");
	});

	it("keeps the user on mfa-setup with the verification form when email setup resend hits 429 cooldown", async () => {
		const fetchApi = vi.fn<typeof fetch>().mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					error:
						"Please wait a moment before requesting another verification code.",
				}),
				{ status: 429 },
			),
		);
		const app = createApp({
			apiBaseUrl: "http://backend:4000",
			fetch: fetchApi,
		});

		const res = await request(app)
			.post("/profile/mfa/setup/email")
			.set("Cookie", `${withCsrfCookie()}; accessToken=customer-access`)
			.type("form")
			.send(withCsrfBody({}));

		expect(res.status).toBe(429);
		expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		expect(res.text).toContain(
			"Please wait a moment before requesting another verification code.",
		);
		expect(res.text).toContain('action="/profile/mfa/setup/verify"');
		expect(res.text).toContain('name="method" value="EMAIL"');
	});

	it("surfaces recovery-code fallback notice when email delivery is unavailable during login", async () => {
		const challengeToken = makePendingJwt("EMAIL");
		const fetchApi = vi.fn<typeof fetch>().mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					status: "MfaRequired",
					mfaRequired: true,
					method: "EMAIL",
					challengeToken,
					expiresIn: 300,
					deliveryUnavailable: true,
				}),
				{ status: 200 },
			),
		);
		const app = createApp({
			apiBaseUrl: "http://backend:4000",
			fetch: fetchApi,
		});

		const loginRes = await request(app)
			.post("/login")
			.set("Cookie", withCsrfCookie())
			.type("form")
			.send(
				withCsrfBody({ email: "ada@example.com", password: "correct-horse" }),
			);
		expect(loginRes.status).toBe(303);
		expect(loginRes.headers.location).toBe("/login/mfa?deliveryUnavailable=1");

		const verifyPage = await request(app)
			.get("/login/mfa?deliveryUnavailable=1")
			.set("Cookie", `mfaChallenge=${challengeToken}`);
		expect(verifyPage.status).toBe(200);
		expect(verifyPage.text).toContain("one-time recovery codes");
	});
});
