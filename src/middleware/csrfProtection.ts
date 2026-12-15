import { randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { NO_STORE_CACHE_CONTROL } from "./cacheControl";

export const CSRF_COOKIE = "__Host-csrfToken";
export const CSRF_FIELD = "_csrf";

const TOKEN_PATTERN = /^[0-9a-f]{64}$/;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface CsrfProtectionOptions {
	generateToken?: () => string;
	publicOrigin?: string | undefined;
}

export const createCsrfToken = (): string => randomBytes(32).toString("hex");

function parseConfiguredOrigin(publicOrigin?: string): string | undefined {
	const trimmed = publicOrigin?.trim();
	if (!trimmed) return undefined;
	const parsed = new URL(trimmed);
	if (
		(parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
		parsed.username ||
		parsed.password ||
		parsed.pathname !== "/" ||
		parsed.search ||
		parsed.hash
	) {
		throw new Error(`Invalid publicOrigin: ${publicOrigin}`);
	}
	return parsed.origin;
}

function resolveExpectedOrigin(
	req: Request,
	configuredOrigin?: string,
): string | undefined {
	if (configuredOrigin) return configuredOrigin;
	const host = req.get("host");
	if (!host) return undefined;
	try {
		return new URL(`${req.protocol}://${host}`).origin;
	} catch {
		return undefined;
	}
}

function isAllowedOrigin(req: Request, configuredOrigin?: string): boolean {
	const origin = req.get("origin");
	if (origin === undefined) return true;
	const expectedOrigin = resolveExpectedOrigin(req, configuredOrigin);
	if (!expectedOrigin) return false;
	try {
		return new URL(origin).origin === expectedOrigin;
	} catch {
		return false;
	}
}

function readSingleCookie(req: Request, name: string): string | undefined {
	const matches = (req.get("cookie") ?? "")
		.split(";")
		.map((part) => part.trim())
		.filter((part) => part.startsWith(`${name}=`));
	if (matches.length !== 1) return undefined;
	const value = matches[0]?.slice(name.length + 1);
	return value && TOKEN_PATTERN.test(value) ? value : undefined;
}

function readSubmittedToken(req: Request): string | undefined {
	if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
		return undefined;
	}
	const body = req.body as Record<string, unknown>;
	const raw = body[CSRF_FIELD];
	delete body[CSRF_FIELD];
	return typeof raw === "string" ? raw : undefined;
}

function tokensMatch(expected: string, actual: string): boolean {
	const expectedBuf = Buffer.from(expected, "utf8");
	const actualBuf = Buffer.from(actual, "utf8");
	if (expectedBuf.length !== actualBuf.length) return false;
	return timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Stateless Double-Submit Cookie CSRF protection:
 * - Issues a host-only Secure `__Host-` CSRF cookie (preventing parent-domain cookie injection
 *   from sibling subdomains) and exposes it via `res.locals.csrfToken`.
 * - Rejects state-changing requests with a cross-origin `Origin` header or without a matching
 *   `_csrf` form field and cookie.
 */
export function csrfProtection({
	generateToken = createCsrfToken,
	publicOrigin,
}: CsrfProtectionOptions = {}) {
	const configuredOrigin = parseConfiguredOrigin(publicOrigin);

	return (req: Request, res: Response, next: NextFunction): void => {
		const cookieToken = readSingleCookie(req, CSRF_COOKIE);

		if (!SAFE_METHODS.has(req.method.toUpperCase())) {
			if (!isAllowedOrigin(req, configuredOrigin)) {
				res
					.status(403)
					.set("Cache-Control", NO_STORE_CACHE_CONTROL)
					.type("text/plain")
					.send("Invalid request origin");
				return;
			}

			const submittedToken = readSubmittedToken(req);
			if (
				!cookieToken ||
				!submittedToken ||
				!TOKEN_PATTERN.test(submittedToken) ||
				!tokensMatch(cookieToken, submittedToken)
			) {
				res
					.status(403)
					.set("Cache-Control", NO_STORE_CACHE_CONTROL)
					.type("text/plain")
					.send("Invalid CSRF token");
				return;
			}
		}

		const token = cookieToken ?? generateToken();
		if (!cookieToken) {
			res.set("Cache-Control", NO_STORE_CACHE_CONTROL);
			res.cookie(CSRF_COOKIE, token, {
				httpOnly: true,
				// Lax keeps the cookie on top-level cross-site GET links (e.g. password reset emails)
				// while blocking cross-site POST submissions.
				sameSite: "lax",
				// Required by the __Host- cookie prefix (Secure, Path=/, no Domain) so sibling
				// subdomains cannot plant a parent-domain CSRF cookie.
				secure: true,
				path: "/",
			});
		}

		res.locals.csrfToken = token;
		next();
	};
}
