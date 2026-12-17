export interface BackendApiErrorFlags {
	challengeExpired?: boolean;
	setupExpired?: boolean;
	reason?: string;
}

export class BackendApiError extends Error {
	constructor(
		public readonly status: number,
		message: string,
		public readonly details: Record<string, string[]> = {},
		public readonly flags: BackendApiErrorFlags = {},
	) {
		super(message);
	}
}

export class BackendApi {
	constructor(
		private readonly baseUrl: string,
		private readonly fetchApi: typeof fetch = fetch,
	) {}

	async request<Result>(
		path: string,
		body?: Record<string, string | number>,
		headers: Record<string, string> = {},
		method?: string,
	): Promise<Result> {
		const { result } = await this.requestWithResponse<Result>(
			path,
			body,
			headers,
			method,
		);
		return result;
	}

	async requestWithResponse<Result>(
		path: string,
		body?: Record<string, string | number>,
		headers: Record<string, string> = {},
		method: string = body ? "POST" : "GET",
	): Promise<{ result: Result; cookies: string[] }> {
		const response = await this.fetchApi(new URL(path, this.baseUrl), {
			method,
			headers: { "Content-Type": "application/json", ...headers },
			...(body ? { body: JSON.stringify(body) } : {}),
			signal: AbortSignal.timeout(5000),
		});
		if (!response.ok) {
			const payload: unknown = await response.json().catch(() => null);
			const error = payload && typeof payload === "object" ? payload : {};
			const details =
				"details" in error && error.details && typeof error.details === "object"
					? Object.fromEntries(
							Object.entries(error.details).filter(
								(entry): entry is [string, string[]] =>
									Array.isArray(entry[1]) &&
									entry[1].every(
										(message: unknown) => typeof message === "string",
									),
							),
						)
					: {};
			const flags: BackendApiErrorFlags = {};
			if (
				"challengeExpired" in error &&
				typeof error.challengeExpired === "boolean"
			) {
				flags.challengeExpired = error.challengeExpired;
			}
			if ("setupExpired" in error && typeof error.setupExpired === "boolean") {
				flags.setupExpired = error.setupExpired;
			}
			if ("reason" in error && typeof error.reason === "string") {
				flags.reason = error.reason;
			}
			throw new BackendApiError(
				response.status,
				"error" in error && typeof error.error === "string"
					? error.error
					: "Request failed",
				details,
				flags,
			);
		}
		return {
			result: (await response.json()) as Result,
			cookies: response.headers.getSetCookie(),
		};
	}
}
