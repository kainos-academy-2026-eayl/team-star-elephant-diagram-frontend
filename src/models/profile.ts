export interface ProfileUser {
	firstName: string;
	lastName: string;
	email: string;
	phone?: string;
	address?: {
		line1: string;
		line2?: string;
		city: string;
		postcode: string;
	};
	memberSince: string;
}

export interface ProfileOrderItem {
	productName: string;
	quantity: number;
	displayUnitPrice: string;
	displaySubtotal: string;
}

export interface ProfileOrder {
	id?: string | number;
	orderNumber?: string | number;
	placedAt: string;
	status: string;
	items: ProfileOrderItem[];
	displayTotal: string;
}

export type MfaMethod = "EMAIL" | "TOTP";

export interface ProfileMfaStatus {
	enabled: boolean;
	method: MfaMethod | null;
	recoveryCodesRemaining: number;
	emailDeliveryAvailable: boolean;
}

export interface TotpSetupResponse {
	method: "TOTP";
	secret: string;
	otpauthUrl: string;
	expiresIn: number;
}

export interface EmailSetupResponse {
	method: "EMAIL";
	expiresIn: number;
}

export interface MfaSetupVerifyResponse {
	status: "enabled";
	method: MfaMethod;
	recoveryCodes: string[];
}

export interface ProfileData {
	user: ProfileUser;
	orders: ProfileOrder[];
	ordersUnavailable?: boolean;
	mfa?: ProfileMfaStatus;
}
