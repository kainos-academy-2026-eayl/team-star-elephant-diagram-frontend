import { CSRF_COOKIE, CSRF_FIELD } from "../middleware/csrfProtection";

export const TEST_CSRF_TOKEN = "a".repeat(64);
export const TEST_CSRF_COOKIE = `${CSRF_COOKIE}=${TEST_CSRF_TOKEN}`;

export const withCsrfCookie = (cookie?: string): string =>
	cookie ? `${cookie}; ${TEST_CSRF_COOKIE}` : TEST_CSRF_COOKIE;

export const withCsrfBody = <T extends Record<string, unknown>>(
	body?: T,
): T & Record<typeof CSRF_FIELD, string> => ({
	...(body ?? ({} as T)),
	[CSRF_FIELD]: TEST_CSRF_TOKEN,
});

export const loginResponse = () =>
	new Response(JSON.stringify({ accessToken: "access-one", expiresIn: 900 }), {
		headers: {
			"Set-Cookie":
				"refreshToken=refresh-one; Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=Strict",
		},
	});
