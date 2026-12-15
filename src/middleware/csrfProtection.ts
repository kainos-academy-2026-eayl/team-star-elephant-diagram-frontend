import { randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { NO_STORE_CACHE_CONTROL } from "./cacheControl";

export const CSRF_COOKIE = "__Host-csrfToken";
export const CSRF_FIELD = "_csrf";

const TOKEN_PATTERN = /^[0-9a-f]{64}$/;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface CsrfProtectionOptions {
	generateToken?: () => string;
}

export const createCsrfToken = (): string => randomBytes(32).toString("hex");

function isAllowedOrigin(req: Request): boolean {
	const origin = req.get("origin");
	if (origin === undefined) return true;
	const host = req.get("host");
	if (!host) return false;
	try {
		const parsedOrigin = new URL(origin);
		if (
			parsedOrigin.protocol !== "https:" &&
			(req.secure || parsedOrigin.protocol !== "http:")
		) {
			return false;
		}
		return (
			parsedOrigin.origin ===
			new URL(`${parsedOrigin.protocol}//${host}`).origin
		);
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
}: CsrfProtectionOptions = {}) {
	return (req: Request, res: Response, next: NextFunction): void => {
		const cookieToken = readSingleCookie(req, CSRF_COOKIE);

		if (!SAFE_METHODS.has(req.method.toUpperCase())) {
			if (!isAllowedOrigin(req)) {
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
