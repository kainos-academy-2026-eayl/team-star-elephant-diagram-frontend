import { readdirSync } from "node:fs";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../app";
import { NO_STORE_CACHE_CONTROL } from "../../middleware/cacheControl";
import { loginResponse, withCsrfBody, withCsrfCookie } from "../testHelpers";

const app = createApp();

describe("auth", () => {
	it.each([
		["/login", "Log in"],
		["/register", "Create your account"],
		["/forgot-password", "Forgot your password?"],
	])("GET %s renders the page", async (path, heading) => {
		expect(readdirSync("src/pages")).toContain(`${path.slice(1)}.njk`);

		const res = await request(app).get(path);

		expect(res.status).toBe(200);
		expect(res.text).toContain(heading);
	});

	it("shows registration confirmation on the login page", async () => {
		const res = await request(app).get("/login?registered=1");

		expect(res.status).toBe(200);
		expect(res.text).toContain("Account created. You can now log in.");
	});

	it("places the forgotten-password prompt below the sign-up prompt", async () => {
		const res = await request(app).get("/login");
		expect(res.text).toContain('href="/forgot-password"');
		expect(res.text.indexOf("Forgot your password?")).toBeGreaterThan(
			res.text.indexOf("Don't have an account?"),
		);
	});

	it("renders reset forms without caching or leaking referrers", async () => {
		const token = "a".repeat(64);
		const res = await request(app).get(`/reset-password?token=${token}`);
		expect(readdirSync("src/pages")).toContain("reset-password.njk");
		expect(res.status).toBe(200);
		expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		expect(res.headers["referrer-policy"]).toBe("no-referrer");
		expect(res.text).toContain(`name="token" value="${token}"`);
		expect(res.text).toContain('autocomplete="new-password"');
	});

	it.each(["", "?token=invalid", "?token=x&token=y"])(
		"rejects a missing or malformed reset token %s",
		async (query) => {
			const res = await request(app).get(`/reset-password${query}`);
			expect(res.status).toBe(400);
			expect(res.text).toContain("This reset link is invalid.");
			expect(res.text).not.toContain("<form");
			expect(res.text).toContain('href="/forgot-password"');
		},
	);

	it("shows generic reset-request confirmation and password-reset success", async () => {
		const sent = await request(app).get("/forgot-password?sent=1");
		expect(sent.text).toContain("If an account exists for that email");
		expect(sent.text).not.toContain("<form");
		const reset = await request(app).get("/login?reset=1");
		expect(reset.text).toContain(
			"Password reset. You can now log in with your new password.",
		);
	});

	it.each([
		[
			"login",
			{ email: "ada@example.com", password: "correct-horse" },
			"/products",
		],
		[
			"forgot-password",
			{ email: "ada@example.com" },
			"/forgot-password?sent=1",
		],
		[
			"reset-password",
			{
				token: "a".repeat(64),
				password: "new-password",
				confirmPassword: "new-password",
			},
			"/login?reset=1",
		],
		[
			"register",
			{
				forename: "Ada",
				surname: "Lovelace",
				email: "ada@example.com",
				password: "correct-horse",
				confirmPassword: "correct-horse",
			},
			"/login?registered=1",
		],
	])(
		"POST /%s forwards JSON to the backend and redirects",
		async (page, values, location) => {
			const fetchApi = vi
				.fn<typeof fetch>()
				.mockResolvedValue(
					page === "login"
						? loginResponse()
						: new Response(JSON.stringify({ status: "ok" })),
				);
			const res = await request(
				createApp({ apiBaseUrl: "http://backend:4000", fetch: fetchApi }),
			)
				.post(`/${page}`)
				.set("Cookie", withCsrfCookie())
				.type("form")
				.send(withCsrfBody(values));
			expect(res.status).toBe(303);
			expect(res.headers.location).toBe(location);
			const [url, options] = fetchApi.mock.calls[0] ?? [];
			expect(String(url)).toBe(`http://backend:4000/${page}`);
			expect(options?.method).toBe("POST");
			const { confirmPassword: _confirmation, ...payload } = values as Record<
				string,
				string
			>;
			expect(JSON.parse(options?.body as string)).toEqual(payload);
		},
	);

	it("does not call the backend when confirmation differs", async () => {
		const fetchApi = vi.fn<typeof fetch>();
		const res = await request(createApp({ fetch: fetchApi }))
			.post("/register")
			.set("Cookie", withCsrfCookie())
			.type("form")
			.send(
				withCsrfBody({
					email: "ada@example.com",
					password: "correct-horse",
					confirmPassword: "different-password",
				}),
			);
		expect(res.status).toBe(400);
		expect(res.text).toContain("Passwords do not match.");
		expect(fetchApi).not.toHaveBeenCalled();
	});

	it("rate-limits repeated authentication submissions", async () => {
		const fetchApi = vi.fn<typeof fetch>().mockResolvedValue(
			new Response(JSON.stringify({ error: "Invalid email or password" }), {
				status: 401,
			}),
		);
		const client = request(createApp({ fetch: fetchApi }));

		for (let attempt = 0; attempt < 10; attempt++) {
			const res = await client
				.post("/login")
				.set("Cookie", withCsrfCookie())
				.type("form")
				.send(
					withCsrfBody({
						email: "ada@example.com",
						password: "wrong-password",
					}),
				);
			expect(res.status).toBe(401);
		}

		const limited = await client
			.post("/login")
			.set("Cookie", withCsrfCookie())
			.type("form")
			.send(
				withCsrfBody({ email: "ada@example.com", password: "wrong-password" }),
			);

		expect(limited.status).toBe(429);
		expect(fetchApi).toHaveBeenCalledTimes(10);
	});

	it("lets RATE_LIMIT_MAX raise the login limit outside production only", async () => {
		vi.stubEnv("RATE_LIMIT_MAX", "25");
		try {
			const fetchApi = vi.fn<typeof fetch>().mockResolvedValue(
				new Response(JSON.stringify({ error: "Invalid email or password" }), {
					status: 401,
				}),
			);
			const login = (app: ReturnType<typeof createApp>) =>
				request(app)
					.post("/login")
					.set("Cookie", withCsrfCookie())
					.type("form")
					.send(
						withCsrfBody({
							email: "ada@example.com",
							password: "wrong-password",
						}),
					);

			vi.stubEnv("NODE_ENV", "development");
			const raised = await login(createApp({ fetch: fetchApi }));
			expect(raised.headers.ratelimit).toMatch(/^"25-in-/);

			vi.stubEnv("NODE_ENV", "production");
			const unchanged = await login(createApp({ fetch: fetchApi }));
			expect(unchanged.headers.ratelimit).toMatch(/^"10-in-/);
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("keeps a failed /login on the form", async () => {
		const fetchApi = vi.fn<typeof fetch>().mockResolvedValue(
			new Response(JSON.stringify({ error: "Invalid email or password" }), {
				status: 401,
			}),
		);
		const res = await request(createApp({ fetch: fetchApi }))
			.post("/login")
			.set("Cookie", withCsrfCookie())
			.type("form")
			.send(
				withCsrfBody({
					email: "ada@example.com",
					password: "wrong-password",
				}),
			);
		expect(res.status).toBe(401);
		expect(res.text).toContain("Invalid email or password");
		expect(res.text).toContain('value="ada@example.com"');
		expect(res.headers.location).toBeUndefined();
		expect(res.text).not.toContain("wrong-password");
		expect(res.text).toContain('action="/login"');
		expect(res.text).toContain('aria-invalid="true"');
		expect(res.text).toContain('aria-describedby="login-error"');
		expect(res.headers["set-cookie"]).toBeUndefined();
	});

	it("rejects local username/password POST /admin/login with 403", async () => {
		const fetchApi = vi.fn<typeof fetch>();
		const res = await request(createApp({ fetch: fetchApi }))
			.post("/admin/login")
			.set("Cookie", withCsrfCookie())
			.type("form")
			.send(
				withCsrfBody({
					email: "ada@example.com",
					password: "wrong-password",
				}),
			);
		expect(res.status).toBe(403);
		expect(res.text).toContain("Local admin password login is disabled.");
		expect(res.headers["set-cookie"]).toBeUndefined();
		expect(fetchApi).not.toHaveBeenCalled();
	});

	it("keeps the token but never passwords after a reset confirmation mismatch", async () => {
		const fetchApi = vi.fn<typeof fetch>();
		const token = "a".repeat(64);
		const res = await request(createApp({ fetch: fetchApi }))
			.post("/reset-password")
			.set("Cookie", withCsrfCookie())
			.type("form")
			.send(
				withCsrfBody({
					token,
					password: "private-password",
					confirmPassword: "different",
				}),
			);
		expect(res.status).toBe(400);
		expect(res.text).toContain("Passwords do not match.");
		expect(res.text).toContain(`value="${token}"`);
		expect(res.text).not.toContain("private-password");
		expect(fetchApi).not.toHaveBeenCalled();
	});

	it.each([
		["/forgot-password", "Invalid email address"],
		["/reset-password", "This reset link is invalid or has expired."],
	])(
		"shows backend rejection for %s without redirecting",
		async (path, error) => {
			const fetchApi = vi
				.fn<typeof fetch>()
				.mockResolvedValue(
					new Response(JSON.stringify({ error }), { status: 400 }),
				);

			const res = await request(createApp({ fetch: fetchApi }))
				.post(path)
				.set("Cookie", withCsrfCookie())
				.type("form")
				.send(
					withCsrfBody({
						email: "ada@example.com",
						token: "a".repeat(64),
						password: "private-password",
						confirmPassword: "private-password",
					}),
				);
			expect(res.status).toBe(400);
			expect(res.text).toContain(error);
			expect(res.text).not.toContain("private-password");
			expect(res.headers.location).toBeUndefined();
		},
	);

	it("shows reset rate-limit errors instead of a service outage", async () => {
		const fetchApi = vi.fn<typeof fetch>().mockResolvedValue(
			new Response(
				JSON.stringify({
					error: "Too many password reset attempts. Please try again later.",
				}),
				{ status: 429 },
			),
		);
		const res = await request(createApp({ fetch: fetchApi }))
			.post("/forgot-password")
			.set("Cookie", withCsrfCookie())
			.type("form")
			.send(withCsrfBody({ email: "ada@example.com" }));
		expect(res.status).toBe(429);
		expect(res.text).toContain("Too many password reset attempts.");
		expect(res.text).not.toContain("temporarily unavailable");
	});

	it("shows backend field validation without exposing the password", async () => {
		const fetchApi = vi.fn<typeof fetch>().mockResolvedValue(
			new Response(
				JSON.stringify({
					error: "Invalid registration details",
					details: { password: ["Too short"] },
				}),
				{ status: 400 },
			),
		);
		const res = await request(createApp({ fetch: fetchApi }))
			.post("/register")
			.set("Cookie", withCsrfCookie())
			.type("form")
			.send(
				withCsrfBody({
					forename: "<script>alert(1)</script>",
					email: "ada@example.com",
					password: "secret",
					confirmPassword: "secret",
				}),
			);
		expect(res.status).toBe(400);
		expect(res.text).toContain("Too short");
		expect(res.text).not.toContain('value="secret"');
		expect(res.text).not.toContain("<script>");
	});

	it("shows backend breached-password rejection on register and reset without echoing or logging the password", async () => {
		const error =
			"This password has appeared in a known data breach. Please choose a different password.";
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			for (const path of ["/register", "/reset-password"] as const) {
				const fetchApi = vi
					.fn<typeof fetch>()
					.mockResolvedValue(
						new Response(JSON.stringify({ error }), { status: 400 }),
					);
				const res = await request(createApp({ fetch: fetchApi }))
					.post(path)
					.set("Cookie", withCsrfCookie())
					.type("form")
					.send(
						withCsrfBody({
							forename: "Ada",
							surname: "Lovelace",
							email: "ada@example.com",
							token: "a".repeat(64),
							password: "Password123",
							confirmPassword: "Password123",
						}),
					);
				expect(res.status).toBe(400);
				expect(res.text).toContain(error);
				expect(res.text).not.toContain("Password123");
				expect(res.headers.location).toBeUndefined();
			}
			expect(consoleSpy).not.toHaveBeenCalled();
		} finally {
			consoleSpy.mockRestore();
		}
	});

	it.each(["/login", "/register", "/forgot-password", "/reset-password"])(
		"handles an unavailable backend for %s",
		async (path) => {
			const fetchApi = vi
				.fn<typeof fetch>()
				.mockRejectedValue(new Error("Connection refused"));
			const res = await request(createApp({ fetch: fetchApi }))
				.post(path)
				.set("Cookie", withCsrfCookie())
				.type("form")
				.send(
					withCsrfBody({
						password: "correct-horse",
						confirmPassword: "correct-horse",
					}),
				);
			expect(res.status).toBe(503);
			expect(res.text).toContain("temporarily unavailable");
			expect(res.text).not.toContain("Connection refused");
		},
	);
});

describe("admin login return path", () => {
	it("keeps the requested admin page through the login form", async () => {
		const form = await request(createApp()).get(
			"/admin/login?reason=expired&returnTo=%2Fadmin%2Fusers%3Fq%3Dada%26page%3D2",
		);

		expect(form.text).toContain(
			"Your session has expired. Please log in again.",
		);
		expect(form.text).toContain(
			'<input type="hidden" name="returnTo" value="/admin/users?q=ada&amp;page=2">',
		);
	});

	it("explains forbidden access on the admin login", async () => {
		const form = await request(createApp()).get(
			"/admin/login?reason=forbidden",
		);

		expect(form.text).toContain(
			"You need a staff account to access that page.",
		);
		expect(form.text).not.toContain("Your session has expired.");
	});

	it("shows no reason message for an unknown reason", async () => {
		const form = await request(createApp()).get(
			"/admin/login?reason=%3Cscript%3E",
		);

		expect(form.text).not.toContain("Your session has expired.");
		expect(form.text).not.toContain("You need a staff account");
		expect(form.text).not.toContain("<script>");
	});

	it("drops unsafe return paths from the admin login form", async () => {
		const form = await request(createApp()).get(
			"/admin/login?returnTo=https%3A%2F%2Fevil.example",
		);

		expect(form.text).not.toContain('name="returnTo"');
	});

	it("returns the admin to the requested page after SSO callback", async () => {
		const fetchApi = vi.fn<typeof fetch>().mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					accessToken: "access-one",
					expiresIn: 900,
					returnTo: "/admin/users?q=ada&page=2",
				}),
				{
					status: 200,
					headers: {
						"set-cookie":
							"refreshToken=refresh-one; Path=/; HttpOnly; Secure; SameSite=Strict",
					},
				},
			),
		);
		const res = await request(createApp({ fetch: fetchApi }))
			.get("/admin/sso/callback?code=c1&state=s1")
			.set("Cookie", "__Host-adminSsoState=st1");

		expect(res.status).toBe(200);
		expect(res.text).toContain('content="0;url=/admin/users?q=ada&amp;page=2"');
	});

	it.each([
		"https://evil.example",
		"//evil.example",
		"/admin/login",
		"/products",
	])(
		"ignores the unsafe return path %s after SSO callback",
		async (returnTo) => {
			const fetchApi = vi.fn<typeof fetch>().mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						accessToken: "access-one",
						expiresIn: 900,
						returnTo,
					}),
					{
						status: 200,
						headers: {
							"set-cookie":
								"refreshToken=refresh-one; Path=/; HttpOnly; Secure; SameSite=Strict",
						},
					},
				),
			);
			const res = await request(createApp({ fetch: fetchApi }))
				.get("/admin/sso/callback?code=c1&state=s1")
				.set("Cookie", "__Host-adminSsoState=st1");

			expect(res.status).toBe(200);
			expect(res.text).toContain('content="0;url=/admin"');
		},
	);

	it("keeps the return path when local admin login is rejected", async () => {
		const fetchApi = vi.fn<typeof fetch>();
		const res = await request(createApp({ fetch: fetchApi }))
			.post("/admin/login")
			.set("Cookie", withCsrfCookie())
			.type("form")
			.send(
				withCsrfBody({
					email: "admin@example.com",
					password: "wrong",
					returnTo: "/admin/users/7",
				}),
			);

		expect(res.status).toBe(403);
		expect(res.text).toContain(
			'<input type="hidden" name="returnTo" value="/admin/users/7">',
		);
	});

	it("leaves the customer login unchanged", async () => {
		const form = await request(createApp()).get(
			"/login?reason=expired&returnTo=%2Fadmin%2Fusers",
		);
		expect(form.text).not.toContain('name="returnTo"');
		expect(form.text).not.toContain("Your session has expired.");

		const fetchApi = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(loginResponse());
		const res = await request(createApp({ fetch: fetchApi }))
			.post("/login")
			.set("Cookie", withCsrfCookie())
			.type("form")
			.send(
				withCsrfBody({
					email: "ada@example.com",
					password: "correct-horse",
					returnTo: "/admin/users",
				}),
			);
		expect(res.headers.location).toBe("/products");
	});
});
