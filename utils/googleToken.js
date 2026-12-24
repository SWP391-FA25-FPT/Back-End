import { OAuth2Client } from "google-auth-library";

// Xác minh ID token hoặc access token Google. Chỉ nhận token cấp cho đúng ứng dụng này.
export const verifyGoogleToken = async (
  token,
  {
    clientId = process.env.GOOGLE_CLIENT_ID,
    client = new OAuth2Client(clientId),
    fetchImpl = fetch,
  } = {}
) => {
  // Thiếu client id thì verifyIdToken bỏ qua bước kiểm tra audience, nên phải từ chối.
  if (!clientId) throw new Error("GOOGLE_CLIENT_ID is not set");

  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken: token, audience: clientId });
    payload = ticket.getPayload();
  } catch {
    payload = null;
  }

  if (payload) {
    if (!payload.email_verified) throw new Error("Google email is not verified");
    return { googleId: payload.sub, email: payload.email, name: payload.name, picture: payload.picture };
  }

  const { aud } = await client.getTokenInfo(token);
  if (aud !== clientId) throw new Error("Google token was issued to another application");

  const response = await fetchImpl("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error("Failed to get user info from Google");

  const info = await response.json();
  if (!info.verified_email) throw new Error("Google email is not verified");
  return { googleId: info.id, email: info.email, name: info.name, picture: info.picture };
};
