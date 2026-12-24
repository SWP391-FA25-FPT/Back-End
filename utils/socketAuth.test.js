import { test, mock } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { socketAuth } from "./socketAuth.js";
import User from "../models/User.model.js";

const secret = process.env.JWT_SECRET || "default-secret";

const run = async (token, user = { _id: "u1", banned: false }) => {
  const find = mock.method(User, "findById", () => ({ select: async () => user }));
  const socket = { handshake: { auth: token ? { token } : {} }, data: {} };
  let error;
  await socketAuth(socket, (e) => { error = e; });
  find.mock.restore();
  return { error, userId: socket.data.userId };
};

test("từ chối kết nối không token, token giả, tài khoản bị khoá hoặc đã xoá", async () => {
  const good = jwt.sign({ id: "u1" }, secret);
  for (const result of [
    await run(undefined),
    await run(jwt.sign({ id: "u1" }, "wrong-secret")),
    await run(good, { _id: "u1", banned: true }),
    await run(good, null),
  ]) {
    assert.ok(result.error);
    assert.equal(result.userId, undefined);
  }
});

test("lấy userId từ token", async () => {
  const result = await run(jwt.sign({ id: "u1" }, secret));
  assert.equal(result.error, undefined);
  assert.equal(result.userId, "u1");
});
