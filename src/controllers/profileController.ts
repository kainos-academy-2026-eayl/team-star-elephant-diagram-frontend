import type { Request, Response } from "express";
import { renderSVG } from "uqr";
import { BackendApiError } from "../backendApi";
import type { MfaMethod } from "../models/profile";
import type { ProfileService } from "../services/profileService";

export class ProfileController {
	constructor(private readonly profileService: ProfileService) {}

	async getProfile(req: Request, res: Response): Promise<void> {
		try {
			const profile = await this.profileService.getProfile(req, res);
			res.render("profile", {
				...profile,
				mfaDisabled: req.query.mfaDisabled === "1",
				mfaCancelled: req.query.mfaCancelled === "1",
				mfaSetupExpired: req.query.mfaSetupExpired === "1",
			});
		} catch (error) {
			if (error instanceof BackendApiError && error.status === 401) {
				res.redirect(303, "/login");
				return;
			}
			res.status(503).render("profile", {
				user: {
					firstName: "",
					lastName: "",
					email: "",
					memberSince: "",
				},
				orders: [],
				error: "Your profile is temporarily unavailable. Please try again.",
			});
		}
	}

	async postStartTotpMfa(req: Request, res: Response): Promise<void> {
		try {
			const setup = await this.profileService.startTotpMfaSetup(req, res);
			const qrSvg = renderSVG(setup.otpauthUrl);
			res.render("mfa-setup", {
				method: "TOTP" as MfaMethod,
				secret: setup.secret,
				qrSvg,
			});
		} catch (error) {
			await this.handleMfaProfileError(req, res, error);
		}
	}

	async postStartEmailMfa(req: Request, res: Response): Promise<void> {
		try {
			await this.profileService.startEmailMfaSetup(req, res);
			res.render("mfa-setup", {
				method: "EMAIL" as MfaMethod,
				codeSent: true,
			});
		} catch (error) {
			if (error instanceof BackendApiError && error.status === 429) {
				res.status(429).render("mfa-setup", {
					method: "EMAIL" as MfaMethod,
					error: error.message,
				});
				return;
			}
			await this.handleMfaProfileError(req, res, error);
		}
	}

	async postVerifyMfaSetup(req: Request, res: Response): Promise<void> {
		const rawMethod = req.body?.method;
		const method: MfaMethod = rawMethod === "EMAIL" ? "EMAIL" : "TOTP";
		const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";

		if (!code) {
			res.status(400).render("mfa-setup", {
				method,
				error: "Enter the 6-digit verification code.",
			});
			return;
		}

		try {
			const result = await this.profileService.verifyMfaSetup(req, res, code);
			res.render("mfa-recovery-codes", {
				method: result.method,
				recoveryCodes: result.recoveryCodes,
			});
		} catch (error) {
			if (error instanceof BackendApiError && error.status === 401) {
				res.redirect(303, "/login");
				return;
			}
			if (
				error instanceof BackendApiError &&
				error.status === 400 &&
				error.flags.setupExpired
			) {
				res.redirect(303, "/profile?mfaSetupExpired=1");
				return;
			}
			const rejected =
				error instanceof BackendApiError &&
				[400, 409, 429].includes(error.status);
			if (!rejected) console.error("MFA setup verification failed", error);
			res.status(rejected ? error.status : 503).render("mfa-setup", {
				method,
				error: rejected
					? error.message
					: "Unable to verify MFA setup right now. Please try again.",
			});
		}
	}

	async postCancelMfaSetup(req: Request, res: Response): Promise<void> {
		try {
			await this.profileService.cancelMfaSetup(req, res);
			res.redirect(303, "/profile?mfaCancelled=1");
		} catch (error) {
			if (error instanceof BackendApiError && error.status === 401) {
				res.redirect(303, "/login");
				return;
			}
			res.redirect(303, "/profile");
		}
	}

	async postDisableMfa(req: Request, res: Response): Promise<void> {
		const password =
			typeof req.body?.password === "string" ? req.body.password : "";
		if (!password) {
			await this.renderProfileWithMfaError(
				req,
				res,
				400,
				"Enter your current password to disable MFA.",
			);
			return;
		}
		try {
			await this.profileService.disableMfa(req, res, password);
			res.redirect(303, "/profile?mfaDisabled=1");
		} catch (error) {
			await this.handleMfaProfileError(req, res, error);
		}
	}

	private async handleMfaProfileError(
		req: Request,
		res: Response,
		error: unknown,
	): Promise<void> {
		if (error instanceof BackendApiError && error.status === 401) {
			res.redirect(303, "/login");
			return;
		}
		const rejected =
			error instanceof BackendApiError &&
			[400, 409, 429, 503].includes(error.status);
		if (!rejected) console.error("MFA profile action failed", error);
		await this.renderProfileWithMfaError(
			req,
			res,
			rejected ? error.status : 503,
			rejected
				? error.message
				: "Two-factor authentication is temporarily unavailable. Please try again.",
		);
	}

	private async renderProfileWithMfaError(
		req: Request,
		res: Response,
		status: number,
		mfaError: string,
	): Promise<void> {
		try {
			const profile = await this.profileService.getProfile(req, res);
			res.status(status).render("profile", { ...profile, mfaError });
		} catch (error) {
			if (error instanceof BackendApiError && error.status === 401) {
				res.redirect(303, "/login");
				return;
			}
			res.status(503).render("profile", {
				user: {
					firstName: "",
					lastName: "",
					email: "",
					memberSince: "",
				},
				orders: [],
				error: "Your profile is temporarily unavailable. Please try again.",
			});
		}
	}
}
