import { test } from "node:test";
import assert from "node:assert/strict";
import { rejectOperators, stringFieldsOnly } from "./sanitize.middleware.js";

const run = (middleware, req) => {
  const out = { passed: false, status: 200 };
  const res = {
    status(code) { out.status = code; return this; },
    json() { return this; },
  };
  middleware({ body: {}, query: {}, ...req }, res, () => { out.passed = true; });
  return out;
};

test("chặn khoá bắt đầu bằng $ trong body và query, kể cả lồng sâu", () => {
  for (const req of [
    { body: { email: { $ne: null } } },
    { body: { a: [{ b: { $gt: "" } }] } },
    { query: { status: { $ne: "x" } } },
  ]) {
    assert.deepEqual(run(rejectOperators, req), { passed: false, status: 400 });
  }
});

test("cho qua dữ liệu bình thường, kể cả giá trị chứa $", () => {
  const req = { body: { password: "$abc", items: [{ name: "cơm" }], n: 1, x: null } };
  assert.equal(run(rejectOperators, req).passed, true);
});

test("route đăng nhập chỉ nhận chuỗi", () => {
  assert.equal(run(stringFieldsOnly, { body: { email: "a@b.c", otp: "123456" } }).passed, true);
  assert.equal(run(stringFieldsOnly, { body: undefined }).passed, true);
  for (const email of [["a@b.c", "d@e.f"], { x: 1 }, 1, true]) {
    assert.equal(run(stringFieldsOnly, { body: { email } }).status, 400);
  }
});
