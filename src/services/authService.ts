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
