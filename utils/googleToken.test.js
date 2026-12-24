import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyGoogleToken } from "./googleToken.js";

const CLIENT_ID = "app.apps.googleusercontent.com";
const profile = { id: "g1", email: "user@example.com", verified_email: true, name: "User", picture: "p" };

const deps = ({ aud = CLIENT_ID, info = profile, idPayload, clientId = CLIENT_ID } = {}) => ({
  clientId,
  client: {
    async verifyIdToken() {
      if (!idPayload) throw new Error("not an id token");
      return { getPayload: () => idPayload };
    },
    async getTokenInfo() { return { aud }; },
  },
  fetchImpl: async () => ({ ok: true, json: async () => info }),
});

test("nhận access token cấp cho đúng ứng dụng", async () => {
  assert.deepEqual(await verifyGoogleToken("t", deps()), {
    googleId: "g1", email: "user@example.com", name: "User", picture: "p",
  });
});

test("từ chối access token cấp cho ứng dụng khác", async () => {
  await assert.rejects(verifyGoogleToken("t", deps({ aud: "other" })));
});

test("từ chối email chưa được Google xác thực", async () => {
  await assert.rejects(verifyGoogleToken("t", deps({ info: { ...profile, verified_email: false } })));
  const idPayload = { sub: "g1", email: "user@example.com", email_verified: false };
  await assert.rejects(verifyGoogleToken("t", deps({ idPayload })));
});

test("thiếu GOOGLE_CLIENT_ID thì từ chối mọi token", async () => {
  await assert.rejects(verifyGoogleToken("t", deps({ clientId: "", aud: "" })));
  const idPayload = { sub: "g1", email: "user@example.com", email_verified: true };
  await assert.rejects(verifyGoogleToken("t", deps({ clientId: null, idPayload })));
});
