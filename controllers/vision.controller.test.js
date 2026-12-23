import { test } from "node:test";
import assert from "node:assert/strict";
import { createRecognizeHandler } from "./vision.controller.js";
import { requirePremium } from "../middleware/auth.middleware.js";
import { findUnmatched } from "../utils/unmatched.js";

const res = () => ({ code: 200, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
const file = { buffer: Buffer.from("x"), mimetype: "image/jpeg" };

test("không có file → 400", async () => {
  const r = res();
  await createRecognizeHandler(async () => ({}))({}, r);
  assert.equal(r.code, 400);
});
test("trả kết quả nhận diện", async () => {
  const r = res();
  await createRecognizeHandler(async () => ({ isFood: false, dishName: "", confidence: 0, items: [] }))({ file }, r);
  assert.equal(r.body.success, true);
  assert.equal(r.body.isFood, false);
});
test("AI lỗi → 502, không lộ chi tiết", async () => {
  const r = res();
  await createRecognizeHandler(async () => { throw new Error("API key abc"); })({ file }, r);
  assert.equal(r.code, 502);
  assert.ok(!r.body.error.includes("abc"));
});
test("requirePremium chặn free và thiếu subscription", () => {
  for (const user of [{}, { subscription: { status: "free" } }]) {
    const r = res();
    requirePremium({ user }, r, () => assert.fail("không được next"));
    assert.equal(r.code, 403);
  }
  let passed = false;
  requirePremium({ user: { subscription: { status: "sub" } } }, res(), () => { passed = true; });
  assert.ok(passed);
});
test("findUnmatched trả dòng gốc Edamam không parse được", () => {
  const data = { ingredients: [{ parsed: [{}] }, { text: "?" }] };
  assert.deepEqual(findUnmatched(["200 g cơm", "1 g abc"], data), ["1 g abc"]);
  assert.deepEqual(findUnmatched(["a"], data), []); // lệch số dòng thì không đoán
});
