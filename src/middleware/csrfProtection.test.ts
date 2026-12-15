import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { NO_STORE_CACHE_CONTROL } from "./cacheControl";
import {
	CSRF_COOKIE,
	CSRF_FIELD,
	type CsrfProtectionOptions,
	csrfProtection,
} from "./csrfProtection";

const VALID_TOKEN = "a".repeat(64);
const OTHER_TOKEN = "b".repeat(64);

function createFixture(
	options?: CsrfProtectionOptions,
	{ trustProxy = false }: { trustProxy?: boolean } = {},
) {
	const handled = vi.fn();
	const app = express();
	if (trustProxy) {
		app.set("trust proxy", true);
	}
	app.use(express.urlencoded({ extended: false }));
	app.use(express.json());
	app.use(csrfProtection(options));

	app.get("/form", (_req, res) => {
		res.status(200).json({ csrfToken: res.locals.csrfToken });
	});

	app.post("/submit", (req, res) => {
		handled(req.body);
		res.status(200).json({
			body: req.body,
			csrfToken: res.locals.csrfToken,
		});
	});

	app.delete("/submit", (req, res) => {
		handled(req.body);
		res.status(200).json({ ok: true });
	});

	return { app, handled };
}

describe("csrfProtection middleware", () => {
	it("issues a host-only Secure HttpOnly SameSite=Lax __Host- cookie with no-store on GET", async () => {
		const { app } = createFixture({ generateToken: () => VALID_TOKEN });

		const res = await request(app).get("/form");

		expect(res.status).toBe(200);
		expect(res.body.csrfToken).toBe(VALID_TOKEN);
		expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		expect(CSRF_COOKIE).toBe("__Host-csrfToken");
		const setCookie = res.headers["set-cookie"]?.[0] ?? "";
		expect(setCookie).toContain(`${CSRF_COOKIE}=${VALID_TOKEN}`);
		expect(setCookie).toContain("HttpOnly");
		expect(setCookie).toContain("SameSite=Lax");
		expect(setCookie).toContain("Secure");
		expect(setCookie).toContain("Path=/");
		expect(setCookie).not.toMatch(/;\s*Domain=/i);
	});

	it("ignores a legacy parent-domain csrfToken cookie and mints a fresh __Host- cookie", async () => {
		const { app } = createFixture({ generateToken: () => VALID_TOKEN });

		const res = await request(app)
			.get("/form")
			.set("Cookie", `csrfToken=${OTHER_TOKEN}`);

		expect(res.status).toBe(200);
		expect(res.body.csrfToken).toBe(VALID_TOKEN);
		expect(res.headers["set-cookie"]?.[0]).toContain(
			`${CSRF_COOKIE}=${VALID_TOKEN}`,
		);
	});

	it("reuses an existing valid CSRF cookie without setting a new one", async () => {
		const generateToken = vi.fn(() => OTHER_TOKEN);
		const { app } = createFixture({ generateToken });

		const res = await request(app)
			.get("/form")
			.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`);

		expect(res.status).toBe(200);
		expect(res.body.csrfToken).toBe(VALID_TOKEN);
		expect(res.headers["set-cookie"]).toBeUndefined();
		expect(generateToken).not.toHaveBeenCalled();
	});

	it("replaces a malformed CSRF cookie on GET", async () => {
		const { app } = createFixture({ generateToken: () => VALID_TOKEN });

		const res = await request(app)
			.get("/form")
			.set("Cookie", `${CSRF_COOKIE}=not-a-valid-token`);

		expect(res.status).toBe(200);
		expect(res.body.csrfToken).toBe(VALID_TOKEN);
		expect(res.headers["set-cookie"]?.[0]).toContain(
			`${CSRF_COOKIE}=${VALID_TOKEN}`,
		);
	});

	it("accepts a POST with matching cookie and form field, strips _csrf, and keeps csrfToken in res.locals", async () => {
		const { app, handled } = createFixture();

		const res = await request(app)
			.post("/submit")
			.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`)
			.type("form")
			.send({ [CSRF_FIELD]: VALID_TOKEN, email: "alex@example.com" });

		expect(res.status).toBe(200);
		expect(handled).toHaveBeenCalledWith({ email: "alex@example.com" });
		expect(res.body.csrfToken).toBe(VALID_TOKEN);
	});

	it("rejects POST when the CSRF cookie is missing", async () => {
		const { app, handled } = createFixture();

		const res = await request(app)
			.post("/submit")
			.type("form")
			.send({ [CSRF_FIELD]: VALID_TOKEN });

		expect(res.status).toBe(403);
		expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		expect(handled).not.toHaveBeenCalled();
	});

	it("rejects POST when the _csrf form field is missing", async () => {
		const { app, handled } = createFixture();

		const res = await request(app)
			.post("/submit")
			.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`)
			.type("form")
			.send({ email: "alex@example.com" });

		expect(res.status).toBe(403);
		expect(handled).not.toHaveBeenCalled();
	});

	it("rejects POST when cookie and form field do not match", async () => {
		const { app, handled } = createFixture();

		const res = await request(app)
			.post("/submit")
			.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`)
			.type("form")
			.send({ [CSRF_FIELD]: OTHER_TOKEN });

		expect(res.status).toBe(403);
		expect(handled).not.toHaveBeenCalled();
	});

	it("rejects POST when malformed tokens match each other", async () => {
		const { app, handled } = createFixture();

		const res = await request(app)
			.post("/submit")
			.set("Cookie", `${CSRF_COOKIE}=short-token`)
			.type("form")
			.send({ [CSRF_FIELD]: "short-token" });

		expect(res.status).toBe(403);
		expect(handled).not.toHaveBeenCalled();
	});

	it("rejects POST when duplicate CSRF cookies are sent", async () => {
		const { app, handled } = createFixture();

		const res = await request(app)
			.post("/submit")
			.set(
				"Cookie",
				`${CSRF_COOKIE}=${VALID_TOKEN}; ${CSRF_COOKIE}=${VALID_TOKEN}`,
			)
			.type("form")
			.send({ [CSRF_FIELD]: VALID_TOKEN });

		expect(res.status).toBe(403);
		expect(handled).not.toHaveBeenCalled();
	});

	it("rejects POST when duplicate _csrf form fields produce an array", async () => {
		const { app, handled } = createFixture();

		const res = await request(app)
			.post("/submit")
			.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`)
			.type("form")
			.send(`${CSRF_FIELD}=${VALID_TOKEN}&${CSRF_FIELD}=${VALID_TOKEN}`);

		expect(res.status).toBe(403);
		expect(handled).not.toHaveBeenCalled();
	});

	it("also protects other unsafe HTTP methods such as DELETE", async () => {
		const { app, handled } = createFixture();

		const rejected = await request(app)
			.delete("/submit")
			.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`);
		expect(rejected.status).toBe(403);
		expect(handled).not.toHaveBeenCalled();

		const accepted = await request(app)
			.delete("/submit")
			.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`)
			.send({ [CSRF_FIELD]: VALID_TOKEN });
		expect(accepted.status).toBe(200);
		expect(handled).toHaveBeenCalledTimes(1);
	});

	it("accepts POST from same-origin http when the request protocol is http", async () => {
		const { app, handled } = createFixture();

		const res = await request(app)
			.post("/submit")
			.set("Host", "shop.example")
			.set("Origin", "http://shop.example")
			.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`)
			.type("form")
			.send({ [CSRF_FIELD]: VALID_TOKEN });

		expect(res.status).toBe(200);
		expect(handled).toHaveBeenCalledTimes(1);
	});

	it("rejects a cross-scheme https Origin on an untrusted plain-http request even with spoofed X-Forwarded-Proto", async () => {
		const { app, handled } = createFixture();

		const res = await request(app)
			.post("/submit")
			.set("X-Forwarded-Proto", "https")
			.set("Host", "shop.example")
			.set("Origin", "https://shop.example")
			.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`)
			.type("form")
			.send({ [CSRF_FIELD]: VALID_TOKEN });

		expect(res.status).toBe(403);
		expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		expect(handled).not.toHaveBeenCalled();
	});

	it("accepts https Origin and rejects cross-scheme http Origin behind a trusted HTTPS proxy", async () => {
		const { app, handled } = createFixture(undefined, { trustProxy: true });

		const accepted = await request(app)
			.post("/submit")
			.set("X-Forwarded-Proto", "https")
			.set("Host", "shop.example")
			.set("Origin", "https://shop.example")
			.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`)
			.type("form")
			.send({ [CSRF_FIELD]: VALID_TOKEN });

		expect(accepted.status).toBe(200);
		expect(handled).toHaveBeenCalledTimes(1);

		const rejected = await request(app)
			.post("/submit")
			.set("X-Forwarded-Proto", "https")
			.set("Host", "shop.example")
			.set("Origin", "http://shop.example")
			.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`)
			.type("form")
			.send({ [CSRF_FIELD]: VALID_TOKEN });

		expect(rejected.status).toBe(403);
		expect(rejected.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		expect(handled).toHaveBeenCalledTimes(1);
	});

	it("uses explicit publicOrigin independently of req.secure and rejects cross-scheme http Origin", async () => {
		const { app, handled } = createFixture({
			publicOrigin: "https://shop.example",
		});

		const accepted = await request(app)
			.post("/submit")
			.set("Host", "shop.example")
			.set("Origin", "https://shop.example")
			.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`)
			.type("form")
			.send({ [CSRF_FIELD]: VALID_TOKEN });

		expect(accepted.status).toBe(200);
		expect(handled).toHaveBeenCalledTimes(1);

		const crossScheme = await request(app)
			.post("/submit")
			.set("Host", "shop.example")
			.set("Origin", "http://shop.example")
			.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`)
			.type("form")
			.send({ [CSRF_FIELD]: VALID_TOKEN });

		expect(crossScheme.status).toBe(403);
		expect(crossScheme.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
		expect(handled).toHaveBeenCalledTimes(1);
	});

	it.each(["not-a-url", "ftp://shop.example", "https://shop.example/path"])(
		"rejects invalid publicOrigin configuration %j",
		(publicOrigin) => {
			expect(() => csrfProtection({ publicOrigin })).toThrow();
		},
	);

	it.each([
		"https://evil.example",
		"https://attacker.other-env.uksouth.azurecontainerapps.io",
		"null",
		"",
	])(
		"rejects POST with cross-origin or invalid Origin %j even when tokens match",
		async (origin) => {
			const { app, handled } = createFixture();

			const res = await request(app)
				.post("/submit")
				.set("Host", "sed-frontend.my-env.uksouth.azurecontainerapps.io")
				.set("Origin", origin)
				.set("Cookie", `${CSRF_COOKIE}=${VALID_TOKEN}`)
				.type("form")
				.send({ [CSRF_FIELD]: VALID_TOKEN });

			expect(res.status).toBe(403);
			expect(res.headers["cache-control"]).toBe(NO_STORE_CACHE_CONTROL);
			expect(handled).not.toHaveBeenCalled();
		},
	);
});
