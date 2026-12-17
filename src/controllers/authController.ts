import type { Request, Response } from "express";
import { BackendApiError } from "../backendApi";
import { NO_STORE_CACHE_CONTROL } from "../middleware/cacheControl";
import type { MfaMethod } from "../models/profile";
import {
	type AuthService,
	isMfaChallengeResponse,
} from "../services/authService";
import type { LoginResponse, SessionService } from "../services/sessionService";
import { safeAdminReturnTo } from "../validators/returnTo";
import { getCartCount } from "./cartCount";

const MFA_CHALLENGE_COOKIE = "mfaChallenge";
const MFA_CHALLENGE_COOKIE_OPTIONS = {
	httpOnly: true,
	secure: true,
	sameSite: "strict",
	path: "/login/mfa",
} as const;

const ADMIN_SSO_STATE_COOKIE = "__Host-adminSsoState";
const ADMIN_SSO_STATE_COOKIE_OPTIONS = {
	httpOnly: true,
	secure: true,
	// Lax allows top-level cross-site GET callback redirects from Microsoft Entra ID,
	// and __Host- (Secure, Path=/, no Domain) prevents sibling-subdomain cookie injection.
	sameSite: "lax",
	path: "/",
} as const;

const ADMIN_SSO_REASON_MESSAGES: Readonly<Record<string, string>> = {
	mfa_required:
		"Multi-factor authentication is required for staff sign-in. Complete MFA with your company account and try again.",
	unmapped:
		"Your company account is not provisioned for staff access. Contact an administrator.",
	invalid_state:
		"Your sign-in session expired or could not be verified. Please try again.",
	sso_unavailable:
		"Company SSO is not configured yet. Contact an administrator.",
	sso_failed: "Company SSO sign-in could not be completed. Please try again.",
};

function resolveAllowedSsoOrigin(): string {
	const raw = process.env.ENTRA_AUTHORITY_ORIGIN?.trim();
	if (!raw || process.env.NODE_ENV === "production") {
		return "https://login.microsoftonline.com";
	}
	const parsed = new URL(raw);
	if (
		parsed.protocol !== "http:" ||
		!["localhost", "127.0.0.1"].includes(parsed.hostname)
	) {
		throw new Error(
			"ENTRA_AUTHORITY_ORIGIN must be a local loopback HTTP origin outside production",
		);
	}
	return parsed.origin;
}

function readSingleTokenCookie(req: Request, name: string): string | undefined {
	const matches = (req.get("cookie") ?? "")
		.split(";")
		.map((part) => part.trim())
		.filter((part) => part.startsWith(`${name}=`));
	if (matches.length !== 1) return undefined;
	const value = matches[0]?.slice(name.length + 1);
	return value && /^[A-Za-z0-9._-]+$/.test(value) ? value : undefined;
}

function readMfaChallengeCookie(req: Request): string | undefined {
	return readSingleTokenCookie(req, MFA_CHALLENGE_COOKIE);
}

// Reads the unverified method claim for prompt copy only; the backend verifies every token.
function readMfaMethodFromToken(token: string): MfaMethod | undefined {
	const payload = token.split(".")[1];
	if (!payload) return undefined;
	try {
		const claims: unknown = JSON.parse(
			Buffer.from(payload, "base64url").toString("utf8"),
		);
		if (
			claims &&
			typeof claims === "object" &&
			"method" in claims &&
			(claims.method === "EMAIL" || claims.method === "TOTP")
		) {
			return claims.method;
		}
		return undefined;
	} catch {
		return undefined;
	}
}

export class AuthController {
	constructor(
		private readonly authService: AuthService,
		private readonly sessions: SessionService,
		private readonly publicOrigin?: string,
	) {}

	async getLogin(req: Request, res: Response, admin = false): Promise<void> {
		const mfaExpired = !admin && req.query.mfaExpired === "1";
		const reason =
			admin && typeof req.query.reason === "string" ? req.query.reason : "";
		const ssoError = admin ? ADMIN_SSO_REASON_MESSAGES[reason] : undefined;
		res.render("login", {
			admin,
			cartCount: await getCartCount(this.sessions, req, res),
			registered: req.query.registered === "1",
			passwordReset: req.query.reset === "1",
			...(mfaExpired ? { mfaExpired: true } : {}),
			...(admin
				? {
						returnTo: safeAdminReturnTo(req.query.returnTo),
						sessionExpired: reason === "expired",
						forbidden: reason === "forbidden",
						...(ssoError ? { error: ssoError } : {}),
					}
				: {}),
		});
	}

	async postAdminSsoStart(req: Request, res: Response): Promise<void> {
		const returnTo = safeAdminReturnTo(req.body?.returnTo);
		const origin = this.resolvePublicOrigin(req);
		if (!origin) {
			res.status(400).render("login", {
				admin: true,
				...(returnTo ? { returnTo } : {}),
				error: "Unable to determine callback address for SSO sign-in.",
				cartCount: await getCartCount(this.sessions, req, res),
			});
			return;
		}
		try {
			const started = await this.authService.startAdminSso(
				`${origin}/admin/sso/callback`,
				returnTo,
			);
			const parsedAuthUrl = new URL(started.authorizationUrl);
			if (parsedAuthUrl.origin !== resolveAllowedSsoOrigin()) {
				throw new Error("Untrusted SSO authorization origin");
			}
			res.set("Cache-Control", NO_STORE_CACHE_CONTROL);
			res.cookie(ADMIN_SSO_STATE_COOKIE, started.stateToken, {
				...ADMIN_SSO_STATE_COOKIE_OPTIONS,
				maxAge: started.expiresIn * 1000,
			});
			// Render a same-origin transition document so Chromium's form-action 'self' CSP
			// does not block redirecting a POST form submission to Microsoft Entra ID.
			res.status(200).render("admin-sso-transition", {
				title: "Redirecting to Microsoft SSO",
				heading: "Continuing to Microsoft sign-in",
				message:
					"You are being redirected to Microsoft Entra ID to sign in with MFA.",
				buttonLabel: "Continue to Microsoft sign-in",
				targetUrl: parsedAuthUrl.toString(),
				cartCount: await getCartCount(this.sessions, req, res),
			});
		} catch (error) {
			const rejected =
				error instanceof BackendApiError &&
				[400, 429, 503].includes(error.status);
			if (!rejected) console.error("Admin SSO start failed", error);
			res.status(rejected ? error.status : 503).render("login", {
				admin: true,
				...(returnTo ? { returnTo } : {}),
				error: rejected
					? error.message
					: "Company SSO is temporarily unavailable. Please try again.",
				cartCount: await getCartCount(this.sessions, req, res),
			});
		}
	}

	async getAdminSsoCallback(req: Request, res: Response): Promise<void> {
		res.set("Cache-Control", NO_STORE_CACHE_CONTROL);
		const stateToken = readSingleTokenCookie(req, ADMIN_SSO_STATE_COOKIE);
		res.clearCookie(ADMIN_SSO_STATE_COOKIE, ADMIN_SSO_STATE_COOKIE_OPTIONS);

		if (typeof req.query.error === "string" && req.query.error) {
			res.redirect(303, "/admin/login?reason=sso_failed");
			return;
		}

		const code = typeof req.query.code === "string" ? req.query.code : "";
		const state = typeof req.query.state === "string" ? req.query.state : "";
		if (!code || !state || !stateToken) {
			res.redirect(303, "/admin/login?reason=invalid_state");
			return;
		}

		try {
			const response = await this.authService.exchangeAdminSso(
				code,
				state,
				stateToken,
			);
			this.sessions.establish(res, {
				result: response.result,
				cookies: response.cookies,
			});
			const targetUrl = safeAdminReturnTo(response.result.returnTo) ?? "/admin";
			// Render a same-origin landing page so the next navigation is same-site and
			// Chromium includes the newly issued SameSite=Strict session cookies.
			res.status(200).render("admin-sso-transition", {
				title: "Signing you in",
				heading: "Sign-in complete",
				message: "Taking you to the staff portal now.",
				buttonLabel: "Continue to staff portal",
				targetUrl,
				cartCount: await getCartCount(this.sessions, req, res),
			});
		} catch (error) {
			const reason =
				error instanceof BackendApiError &&
				error.flags.reason &&
				error.flags.reason in ADMIN_SSO_REASON_MESSAGES
					? error.flags.reason
					: "sso_failed";
			if (!(error instanceof BackendApiError)) {
				console.error("Admin SSO callback failed", error);
			}
			res.redirect(303, `/admin/login?reason=${encodeURIComponent(reason)}`);
		}
	}

	private resolvePublicOrigin(req: Request): string | undefined {
		if (this.publicOrigin?.trim()) {
			return new URL(this.publicOrigin.trim()).origin;
		}
		const host = req.get("host");
		if (!host) return undefined;
		try {
			return new URL(`${req.protocol}://${host}`).origin;
		} catch {
			return undefined;
		}
	}

	async getMfaVerify(req: Request, res: Response): Promise<void> {
		const challengeToken = readMfaChallengeCookie(req);
		const method = challengeToken
			? readMfaMethodFromToken(challengeToken)
			: undefined;
		if (!challengeToken || !method) {
			res.clearCookie(MFA_CHALLENGE_COOKIE, MFA_CHALLENGE_COOKIE_OPTIONS);
			res.redirect(303, "/login");
			return;
		}
		res.render("mfa-verify", {
			method,
			resent: req.query.resent === "1",
			deliveryUnavailable: req.query.deliveryUnavailable === "1",
			cartCount: await getCartCount(this.sessions, req, res),
		});
	}

	async postMfaVerify(req: Request, res: Response): Promise<void> {
		const challengeToken = readMfaChallengeCookie(req);
		const method = challengeToken
			? readMfaMethodFromToken(challengeToken)
			: undefined;
		if (!challengeToken || !method) {
			res.clearCookie(MFA_CHALLENGE_COOKIE, MFA_CHALLENGE_COOKIE_OPTIONS);
			res.redirect(303, "/login");
			return;
		}

		const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
		if (!code) {
			res.status(400).render("mfa-verify", {
				method,
				error: "Enter your verification or recovery code.",
				cartCount: await getCartCount(this.sessions, req, res),
			});
			return;
		}

		try {
			const credentials = await this.authService.verifyMfaLogin(
				challengeToken,
				code,
			);
			res.clearCookie(MFA_CHALLENGE_COOKIE, MFA_CHALLENGE_COOKIE_OPTIONS);
			this.sessions.establish(res, credentials);
			res.redirect(303, "/products");
		} catch (error) {
			if (
				error instanceof BackendApiError &&
				error.status === 401 &&
				error.flags.challengeExpired
			) {
				res.clearCookie(MFA_CHALLENGE_COOKIE, MFA_CHALLENGE_COOKIE_OPTIONS);
				res.redirect(303, "/login?mfaExpired=1");
				return;
			}
			const rejected =
				error instanceof BackendApiError &&
				[400, 401, 429].includes(error.status);
			if (!rejected) console.error("MFA verification failed", error);
			res.status(rejected ? error.status : 503).render("mfa-verify", {
				method,
				error: rejected
					? error.message
					: "The service is temporarily unavailable. Please try again.",
				details: rejected ? error.details : {},
				cartCount: await getCartCount(this.sessions, req, res),
			});
		}
	}

	async postMfaResend(req: Request, res: Response): Promise<void> {
		const challengeToken = readMfaChallengeCookie(req);
		const method = challengeToken
			? readMfaMethodFromToken(challengeToken)
			: undefined;
		if (!challengeToken || method !== "EMAIL") {
			res.clearCookie(MFA_CHALLENGE_COOKIE, MFA_CHALLENGE_COOKIE_OPTIONS);
			res.redirect(303, "/login");
			return;
		}

		try {
			await this.authService.resendMfaLoginCode(challengeToken);
			res.redirect(303, "/login/mfa?resent=1");
		} catch (error) {
			if (
				error instanceof BackendApiError &&
				error.status === 401 &&
				error.flags.challengeExpired
			) {
				res.clearCookie(MFA_CHALLENGE_COOKIE, MFA_CHALLENGE_COOKIE_OPTIONS);
				res.redirect(303, "/login?mfaExpired=1");
				return;
			}
			const rejected =
				error instanceof BackendApiError &&
				[400, 401, 429, 503].includes(error.status);
			if (!rejected) console.error("MFA resend failed", error);
			res.status(rejected ? error.status : 503).render("mfa-verify", {
				method,
				error: rejected
					? error.message
					: "The service is temporarily unavailable. Please try again.",
				cartCount: await getCartCount(this.sessions, req, res),
			});
		}
	}

	getRegister(res: Response): void {
		res.render("register");
	}

	async postLogin(req: Request, res: Response, admin = false): Promise<void> {
		if (admin) {
			const returnTo = safeAdminReturnTo(req.body?.returnTo);
			res.status(403).render("login", {
				admin: true,
				...(returnTo ? { returnTo } : {}),
				error:
					"Local admin password login is disabled. Sign in with company SSO.",
				cartCount: await getCartCount(this.sessions, req, res),
			});
			return;
		}
		await this.submit("login", req, res, false);
	}

	async logout(req: Request, res: Response): Promise<void> {
		try {
			await this.sessions.logout(req, res);
			res.redirect(303, "/login");
		} catch (error) {
			console.error("Logout failed", error);
			res.status(503).send("Logout failed. Please try again.");
		}
	}

	async postRegister(req: Request, res: Response): Promise<void> {
		await this.submit("register", req, res);
	}

	getForgotPassword(req: Request, res: Response): void {
		res.render("forgot-password", { sent: req.query.sent === "1" });
	}

	getResetPassword(req: Request, res: Response): void {
		const token = typeof req.query.token === "string" ? req.query.token : "";
		const invalidToken = !/^[a-f0-9]{64}$/.test(token);
		res.status(invalidToken ? 400 : 200).render("reset-password", {
			values: { token: invalidToken ? "" : token },
			invalidToken,
			error: invalidToken
				? "This reset link is invalid. Please request a new one."
				: undefined,
		});
	}

	async postForgotPassword(req: Request, res: Response): Promise<void> {
		await this.submit("forgot-password", req, res);
	}

	async postResetPassword(req: Request, res: Response): Promise<void> {
		await this.submit("reset-password", req, res);
	}

	private async submit(
		page: "login" | "register" | "forgot-password" | "reset-password",
		req: Request,
		res: Response,
		admin = false,
	): Promise<void> {
		const fields =
			page === "register"
				? ["forename", "surname", "email", "password"]
				: page === "forgot-password"
					? ["email"]
					: page === "reset-password"
						? ["token", "password"]
						: ["email", "password"];
		const values: Record<string, string> = Object.fromEntries(
			fields.map((field) => [
				field,
				typeof req.body?.[field] === "string" ? req.body[field] : "",
			]),
		);
		const { password, ...safeValues } = values;
		const returnTo = admin ? safeAdminReturnTo(req.body?.returnTo) : undefined;
		if (
			(page === "register" || page === "reset-password") &&
			password !== req.body?.confirmPassword
		) {
			res.status(400).render(page, {
				values: safeValues,
				error: "Passwords do not match.",
			});
			return;
		}

		try {
			if (page === "register") {
				await this.authService.register(values);
			} else if (page === "forgot-password") {
				await this.authService.forgotPassword(values);
			} else if (page === "reset-password") {
				await this.authService.resetPassword(values);
			} else {
				const response = await this.authService.login(values, admin);
				if (!admin && isMfaChallengeResponse(response.result)) {
					res.set("Cache-Control", NO_STORE_CACHE_CONTROL);
					res.cookie(MFA_CHALLENGE_COOKIE, response.result.challengeToken, {
						...MFA_CHALLENGE_COOKIE_OPTIONS,
						maxAge: response.result.expiresIn * 1000,
					});
					res.redirect(
						303,
						response.result.deliveryUnavailable
							? "/login/mfa?deliveryUnavailable=1"
							: "/login/mfa",
					);
					return;
				}
				this.sessions.establish(res, {
					result: response.result as LoginResponse,
					cookies: response.cookies,
				});
			}
			const destinations = {
				register: "/login?registered=1",
				login: admin ? (returnTo ?? "/admin") : "/products",
				"forgot-password": "/forgot-password?sent=1",
				"reset-password": "/login?reset=1",
			};
			res.redirect(303, destinations[page]);
		} catch (error) {
			const rejected =
				error instanceof BackendApiError &&
				[400, 401, 429].includes(error.status);
			if (!rejected) console.error("Authentication submission failed", error);
			res.status(rejected ? error.status : 503).render(page, {
				admin,
				...(returnTo ? { returnTo } : {}),
				values: safeValues,
				invalidCredentials:
					page === "login" && rejected && error.status === 401,
				error: rejected
					? error.message
					: "The service is temporarily unavailable. Please try again.",
				details: rejected ? error.details : {},
				...(page === "login"
					? { cartCount: await getCartCount(this.sessions, req, res) }
					: {}),
			});
		}
	}
}
