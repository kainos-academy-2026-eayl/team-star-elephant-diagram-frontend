import type { Request, Response } from "express";
import type {
	EmailSetupResponse,
	MfaSetupVerifyResponse,
	ProfileData,
	TotpSetupResponse,
} from "../models/profile";
import type { SessionService } from "./sessionService";

export class ProfileService {
	constructor(private readonly sessions: SessionService) {}

	getProfile(req: Request, res: Response): Promise<ProfileData> {
		return this.sessions.request<ProfileData>("/profile", req, res);
	}

	startTotpMfaSetup(req: Request, res: Response): Promise<TotpSetupResponse> {
		return this.sessions.request<TotpSetupResponse>(
			"/profile/mfa/setup/totp",
			req,
			res,
			{},
			{},
			"POST",
		);
	}

	startEmailMfaSetup(req: Request, res: Response): Promise<EmailSetupResponse> {
		return this.sessions.request<EmailSetupResponse>(
			"/profile/mfa/setup/email",
			req,
			res,
			{},
			{},
			"POST",
		);
	}

	verifyMfaSetup(
		req: Request,
		res: Response,
		code: string,
	): Promise<MfaSetupVerifyResponse> {
		return this.sessions.request<MfaSetupVerifyResponse>(
			"/profile/mfa/setup/verify",
			req,
			res,
			{},
			{ code },
			"POST",
		);
	}

	cancelMfaSetup(req: Request, res: Response): Promise<{ status: string }> {
		return this.sessions.request<{ status: string }>(
			"/profile/mfa/setup/cancel",
			req,
			res,
			{},
			{},
			"POST",
		);
	}

	disableMfa(
		req: Request,
		res: Response,
		password: string,
	): Promise<{ status: string }> {
		return this.sessions.request<{ status: string }>(
			"/profile/mfa/disable",
			req,
			res,
			{},
			{ password },
			"POST",
		);
	}
}
