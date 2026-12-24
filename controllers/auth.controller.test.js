import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { verifyOTP } from "./auth.controller.js";
import User from "../models/User.model.js";

const fakeRes = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

const run = async (user, otp) => {
  const find = mock.method(User, "findOne", async () => user);
  const res = fakeRes();
  await verifyOTP({ body: { email: user.email, otp } }, res);
  find.mock.restore();
  return res;
};

const account = (extra) => ({
  _id: "u1", email: "user@example.com",
  save: async () => {}, toJSON: () => ({ _id: "u1" }), ...extra,
});

test("verify-otp không cấp token cho email đã xác thực", async () => {
  const res = await run(account({ emailVerified: true }), "000000");
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.data, undefined);
});

test("verify-otp vẫn cấp token khi OTP đúng", async () => {
  const res = await run(account({
    emailVerified: false,
    verificationOTP: "123456",
    verificationOTPExpires: new Date(Date.now() + 60000),
  }), "123456");
  assert.equal(res.statusCode, 200);
  assert.ok(res.body.data.token);
});
