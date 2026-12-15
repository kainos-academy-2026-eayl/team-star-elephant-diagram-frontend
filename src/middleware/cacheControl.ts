import type { NextFunction, Request, Response } from "express";

export const NO_STORE_CACHE_CONTROL = "no-store, no-cache, must-revalidate";
export const STATIC_ASSET_MAX_AGE = "1h";
export const STATIC_IMAGE_MAX_AGE = "1d";
export const STATIC_IMAGE_CACHE_CONTROL = "public, max-age=86400";

const STATIC_IMAGE_PATTERN = /\.(?:png|jpe?g|webp|gif|svg|ico)$/i;

export function noStore(
	_req: Request,
	res: Response,
	next: NextFunction,
): void {
	res.set("Cache-Control", NO_STORE_CACHE_CONTROL);
	next();
}

export function setStaticPageCacheControl(
	res: Response,
	filePath: string,
): void {
	if (STATIC_IMAGE_PATTERN.test(filePath)) {
		res.setHeader("Cache-Control", STATIC_IMAGE_CACHE_CONTROL);
	}
}
