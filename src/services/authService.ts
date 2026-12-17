import type { BackendApi } from "../backendApi";
import type { MfaMethod } from "../models/profile";
import type { LoginResponse } from "./sessionService";

export interface MfaLoginChallengeResponse {
	status: "MfaRequired";
	mfaRequired: true;
	method: MfaMethod;
	challengeToken: string;
	expiresIn: number;
	deliveryUnavailable?: boolean;
}

export type CustomerLoginResponse = LoginResponse | MfaLoginChallengeResponse;

export function isMfaChallengeResponse(
	result: CustomerLoginResponse,
): result is MfaLoginChallengeResponse {
	return "mfaRequired" in result && result.mfaRequired === true;
}

export interface AdminSsoStartResponse {
	authorizationUrl: string;
	stateToken: string;
	expiresIn: number;
}

export interface AdminSsoExchangeResponse extends LoginResponse {
	returnTo?: string;
}

export class AuthService {
	constructor(private readonly api: BackendApi) {}

	async register(details: Record<string, string>): Promise<void> {
		await this.api.request("/register", details);
	}

	async login(details: Record<string, string>, admin = false) {
		return this.api.requestWithResponse<CustomerLoginResponse>(
			admin ? "/admin/login" : "/login",
			details,
		);
	}

	async startAdminSso(
		redirectUri: string,
		returnTo?: string,
	): Promise<AdminSsoStartResponse> {
		return this.api.request<AdminSsoStartResponse>("/admin/sso/start", {
			redirectUri,
			...(returnTo ? { returnTo } : {}),
		});
	}

	async exchangeAdminSso(code: string, state: string, stateToken: string) {
		return this.api.requestWithResponse<AdminSsoExchangeResponse>(
			"/admin/sso/exchange",
			{ code, state, stateToken },
		);
	}

	async verifyMfaLogin(challengeToken: string, code: string) {
		return this.api.requestWithResponse<LoginResponse>("/login/mfa/verify", {
			challengeToken,
			code,
		});
	}

	async resendMfaLoginCode(challengeToken: string): Promise<void> {
		await this.api.request("/login/mfa/resend", { challengeToken });
	}

	async forgotPassword(details: Record<string, string>): Promise<void> {
		await this.api.request("/forgot-password", details);
	}

	async resetPassword(details: Record<string, string>): Promise<void> {
		await this.api.request("/reset-password", details);
	}
}
