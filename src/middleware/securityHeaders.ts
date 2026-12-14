import type { NextFunction, Request, Response } from "express";

export const CONTENT_SECURITY_POLICY = [
	"default-src 'self'",
	"script-src 'self'",
	"style-src 'self'",
	"img-src 'self' https:",
	"font-src 'self'",
	"connect-src 'self'",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self'",
	"frame-ancestors 'none'",
].join("; ");

export const PERMISSIONS_POLICY =
	"camera=(), microphone=(), geolocation=(), payment=(), usb=()";

export const STRICT_TRANSPORT_SECURITY = "max-age=31536000";

export function securityHeaders(
	_req: Request,
	res: Response,
	next: NextFunction,
): void {
	res.setHeader("Content-Security-Policy", CONTENT_SECURITY_POLICY);
	res.setHeader("Permissions-Policy", PERMISSIONS_POLICY);
	res.setHeader("Strict-Transport-Security", STRICT_TRANSPORT_SECURITY);
	res.setHeader("X-Frame-Options", "DENY");
	res.setHeader("X-Content-Type-Options", "nosniff");
	res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
	next();
}
