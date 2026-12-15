import { randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { NO_STORE_CACHE_CONTROL } from "./cacheControl";

export const CSRF_COOKIE = "csrfToken";
export const CSRF_FIELD = "_csrf";

const TOKEN_PATTERN = /^[0-9a-f]{64}$/;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface CsrfProtectionOptions {
	generateToken?: () => string;
	secure?: boolean;
}

export const createCsrfToken = (): string => randomBytes(32).toString("hex");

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
 * - Ensures every request has a random 256-bit CSRF cookie and exposes it via `res.locals.csrfToken`.
 * - Rejects state-changing requests unless the submitted `_csrf` field matches the cookie.
 */
export function csrfProtection({
	generateToken = createCsrfToken,
	secure,
}: CsrfProtectionOptions = {}) {
	return (req: Request, res: Response, next: NextFunction): void => {
		const cookieToken = readSingleCookie(req, CSRF_COOKIE);

		if (!SAFE_METHODS.has(req.method.toUpperCase())) {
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
			res.cookie(CSRF_COOKIE, token, {
				httpOnly: true,
				// Lax keeps the cookie on top-level cross-site GET links (e.g. password reset emails)
				// while blocking cross-site POST submissions.
				sameSite: "lax",
				secure: secure ?? (req.secure || process.env.NODE_ENV === "production"),
				path: "/",
			});
		}

		res.locals.csrfToken = token;
		next();
	};
}
