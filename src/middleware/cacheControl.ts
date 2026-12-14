import type { NextFunction, Request, Response } from "express";

export const NO_STORE_CACHE_CONTROL = "no-store, no-cache, must-revalidate";
export const PUBLIC_PAGE_CACHE_CONTROL = "public, max-age=60";
export const PUBLIC_REVALIDATE_CACHE_CONTROL = "public, no-cache";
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

export function applyPublicPageCacheControl(
	res: Response,
	cacheControl: string,
): void {
	res.vary("Cookie").vary("Authorization");
	if (!res.getHeader("Cache-Control")) {
		res.set("Cache-Control", cacheControl);
	}
}

export function setStaticPageCacheControl(
	res: Response,
	filePath: string,
): void {
	if (STATIC_IMAGE_PATTERN.test(filePath)) {
		res.setHeader("Cache-Control", STATIC_IMAGE_CACHE_CONTROL);
	}
}
