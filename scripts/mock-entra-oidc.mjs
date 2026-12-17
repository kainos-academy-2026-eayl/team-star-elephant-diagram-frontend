import {
	createHash,
	createSign,
	generateKeyPairSync,
	randomBytes,
} from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.MOCK_ENTRA_PORT ?? 4099);
const TENANT_ID =
	process.env.ENTRA_TENANT_ID ?? "f2ec3ef9-cca6-46ec-be61-845d74fcae94";
const CLIENT_ID = process.env.ENTRA_CLIENT_ID ?? "ci-mock-entra-client";
const CLIENT_SECRET = process.env.ENTRA_CLIENT_SECRET ?? "ci-mock-entra-secret";
const ISSUER_BASE = `http://127.0.0.1:${PORT}`;
const KID = "ci-mock-rs256-1";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
	modulusLength: 2048,
});
const publicJwk = {
	...publicKey.export({ format: "jwk" }),
	kid: KID,
	use: "sig",
	alg: "RS256",
};

const DEFAULT_PROFILE = {
	oid: "10000000-0000-4000-8000-000000000001",
	tid: TENANT_ID,
	acrs: ["c1"],
	amr: ["pwd", "mfa"],
};

const profiles = new Map();
const issuedCodes = new Map();

function readCookie(req, name) {
	const header = req.headers.cookie ?? "";
	for (const part of header.split(";")) {
		const trimmed = part.trim();
		if (trimmed.startsWith(`${name}=`)) {
			return trimmed.slice(name.length + 1);
		}
	}
	return undefined;
}

function b64url(input) {
	return Buffer.from(input).toString("base64url");
}

function signIdToken(claims) {
	const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT", kid: KID }));
	const payload = b64url(JSON.stringify(claims));
	const signer = createSign("RSA-SHA256");
	signer.update(`${header}.${payload}`);
	const signature = signer.sign(privateKey).toString("base64url");
	return `${header}.${payload}.${signature}`;
}

function readBody(req) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		req.on("data", (c) => chunks.push(c));
		req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
		req.on("error", reject);
	});
}

const server = createServer(async (req, res) => {
	const url = new URL(req.url ?? "/", ISSUER_BASE);

	if (req.method === "GET" && url.pathname === "/health") {
		res.writeHead(200, { "content-type": "application/json" });
		res.end(JSON.stringify({ status: "UP" }));
		return;
	}

	if (req.method === "POST" && url.pathname === "/__control/profiles") {
		const raw = await readBody(req);
		const parsed = raw ? JSON.parse(raw) : {};
		const profileId = randomBytes(16).toString("hex");
		profiles.set(profileId, {
			oid: parsed.oid ?? DEFAULT_PROFILE.oid,
			tid: parsed.tid ?? TENANT_ID,
			acrs: parsed.acrs ?? DEFAULT_PROFILE.acrs,
			amr: parsed.amr ?? DEFAULT_PROFILE.amr,
		});
		res.writeHead(200, { "content-type": "application/json" });
		res.end(JSON.stringify({ profileId }));
		return;
	}

	if (
		req.method === "GET" &&
		url.pathname === `/${TENANT_ID}/discovery/v2.0/keys`
	) {
		res.writeHead(200, { "content-type": "application/json" });
		res.end(JSON.stringify({ keys: [publicJwk] }));
		return;
	}

	if (
		req.method === "GET" &&
		url.pathname === `/${TENANT_ID}/oauth2/v2.0/authorize`
	) {
		const redirectUri = url.searchParams.get("redirect_uri") ?? "";
		const state = url.searchParams.get("state") ?? "";
		const nonce = url.searchParams.get("nonce") ?? "";
		const codeChallenge = url.searchParams.get("code_challenge") ?? "";
		const code = randomBytes(16).toString("hex");
		const profileId = readCookie(req, "mockEntraProfile");
		const profile = (profileId && profiles.get(profileId)) ?? {
			...DEFAULT_PROFILE,
		};
		issuedCodes.set(code, {
			nonce,
			codeChallenge,
			redirectUri,
			profile,
		});
		const dest = new URL(redirectUri);
		dest.searchParams.set("code", code);
		dest.searchParams.set("state", state);
		res.writeHead(302, { location: dest.toString() });
		res.end();
		return;
	}

	if (
		req.method === "POST" &&
		url.pathname === `/${TENANT_ID}/oauth2/v2.0/token`
	) {
		const params = new URLSearchParams(await readBody(req));
		const code = params.get("code") ?? "";
		const codeVerifier = params.get("code_verifier") ?? "";
		const clientId = params.get("client_id") ?? "";
		const clientSecret = params.get("client_secret") ?? "";
		const redirectUri = params.get("redirect_uri") ?? "";

		const record = issuedCodes.get(code);
		issuedCodes.delete(code);
		const computedChallenge = createHash("sha256")
			.update(codeVerifier)
			.digest("base64url");

		if (
			!record ||
			clientId !== CLIENT_ID ||
			clientSecret !== CLIENT_SECRET ||
			redirectUri !== record.redirectUri ||
			computedChallenge !== record.codeChallenge
		) {
			res.writeHead(400, { "content-type": "application/json" });
			res.end(JSON.stringify({ error: "invalid_grant" }));
			return;
		}

		const nowSec = Math.floor(Date.now() / 1000);
		const idToken = signIdToken({
			iss: `${ISSUER_BASE}/${TENANT_ID}/v2.0`,
			aud: CLIENT_ID,
			sub: `sub-${record.profile.oid}`,
			tid: record.profile.tid,
			oid: record.profile.oid,
			nonce: record.nonce,
			...(record.profile.acrs ? { acrs: record.profile.acrs } : {}),
			...(record.profile.amr ? { amr: record.profile.amr } : {}),
			iat: nowSec,
			exp: nowSec + 300,
		});
		res.writeHead(200, { "content-type": "application/json" });
		res.end(JSON.stringify({ token_type: "Bearer", id_token: idToken }));
		return;
	}

	res.writeHead(404);
	res.end("Not Found");
});

server.listen(PORT, "127.0.0.1", () => {
	console.log(`Mock Entra OIDC server listening on ${ISSUER_BASE}`);
});
