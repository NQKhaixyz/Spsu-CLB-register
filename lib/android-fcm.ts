type FirebaseAndroidConfig = {
  appId: string;
  apiKey: string;
  projectId: string;
  senderId: string;
};

type FcmSettings = {
  android: FirebaseAndroidConfig;
  email: string;
  privateKey: string;
};

// Firebase's client configuration identifies the app. The service account stays on the Worker.
export function androidFcmSettings(env: Pick<Cloudflare.Env, "FCM_ANDROID_CONFIG" | "FCM_SERVICE_ACCOUNT">): FcmSettings | undefined {
  if (!env.FCM_ANDROID_CONFIG || !env.FCM_SERVICE_ACCOUNT) return;
  try {
    const file = JSON.parse(env.FCM_ANDROID_CONFIG);
    const account = JSON.parse(env.FCM_SERVICE_ACCOUNT);
    const projectId = file.project_info?.project_id;
    const senderId = file.project_info?.project_number;
    const client = file.client?.find((entry: { client_info?: { android_client_info?: { package_name?: string } } }) =>
      entry.client_info?.android_client_info?.package_name === "vn.nhipdoi.spsu");
    const appId = client?.client_info?.mobilesdk_app_id;
    const apiKey = client?.api_key?.[0]?.current_key;
    if (typeof projectId !== "string" || !/^[a-z][a-z0-9-]{4,29}$/.test(projectId) ||
      typeof senderId !== "string" || !/^\d{5,25}$/.test(senderId) ||
      typeof appId !== "string" || !appId.startsWith(`1:${senderId}:android:`) ||
      typeof apiKey !== "string" || !/^[\w-]{20,100}$/.test(apiKey) ||
      typeof account.client_email !== "string" || !account.client_email.endsWith(".iam.gserviceaccount.com") ||
      account.project_id !== projectId || typeof account.private_key !== "string" ||
      !account.private_key.startsWith("-----BEGIN PRIVATE KEY-----")) return;
    return { android: { appId, apiKey, projectId, senderId }, email: account.client_email, privateKey: account.private_key };
  } catch {
    return;
  }
}

const tokenUrl = "https://oauth2.googleapis.com/token";
const fcmScope = "https://www.googleapis.com/auth/firebase.messaging";
const encode = new TextEncoder();
let cachedToken: { email: string; privateKey: string; token: string; expiresAt: number } | undefined;

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function accessToken(settings: FcmSettings, now: number) {
  if (cachedToken?.email === settings.email && cachedToken.privateKey === settings.privateKey &&
    cachedToken.expiresAt > now + 60_000) return cachedToken.token;
  const seconds = Math.floor(now / 1_000);
  const claims = { iss: settings.email, scope: fcmScope, aud: tokenUrl, iat: seconds, exp: seconds + 3600 };
  const jwt = `${base64url(encode.encode('{"alg":"RS256","typ":"JWT"}'))}.${base64url(encode.encode(JSON.stringify(claims)))}`;
  const pem = settings.privateKey.replace(/-----[^-]+-----|\s/g, "");
  const bytes = Uint8Array.from(atob(pem), character => character.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", bytes, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encode.encode(jwt));
  const response = await fetch(tokenUrl, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt + "." + base64url(new Uint8Array(signature)) }),
  });
  if (!response.ok) throw new Error(`FCM authorization failed (${response.status})`);
  const token: { access_token?: unknown; expires_in?: unknown } = await response.json();
  if (typeof token.access_token !== "string" || typeof token.expires_in !== "number")
    throw new Error("FCM OAuth response did not contain an access token");
  cachedToken = { email: settings.email, privateKey: settings.privateKey, token: token.access_token, expiresAt: now + token.expires_in * 1000 };
  return cachedToken.token;
}

export async function makeAndroidPushSender(settings: FcmSettings, now = Date.now()) {
  const bearer = await accessToken(settings, now);
  const endpoint = `https://fcm.googleapis.com/v1/projects/${settings.android.projectId}/messages:send`;
  return async (token: string, data: { notice: string; binding: string; kind: string }): Promise<"sent" | "retry" | "invalid"> => {
    try {
      const response = await fetch(endpoint, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(4500),
        headers: { "Authorization": "Bearer " + bearer, "Content-Type": "application/json" },
        body: JSON.stringify({ message: { token, data, android: { priority: "HIGH", ttl: "86400s" } } }),
      });
      if (response.ok) return "sent";
      if (response.status === 401 && cachedToken?.token === bearer) cachedToken = undefined;
      const result = await response.json().catch(() => null) as { error?: { details?: { errorCode?: string }[] } } | null;
      if (result?.error?.details?.some(detail => detail.errorCode === "UNREGISTERED" || detail.errorCode === "SENDER_ID_MISMATCH"))
        return "invalid";
      return "retry";
    } catch {
      return "retry";
    }
  };
}
