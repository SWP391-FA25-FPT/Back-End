import { test } from "node:test";
import assert from "node:assert/strict";
import { checkImageBytes, createRecognizeHandler } from "./vision.controller.js";
import { requirePremium } from "../middleware/auth.middleware.js";
import { findUnmatched } from "../utils/unmatched.js";
import { GoogleGenerativeAI } from "@google/generative-ai";

const res = () => ({ code: 200, locals: {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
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
// Việc chặn theo gói do công tắc PREMIUM_GATES_ENABLED quyết định (đang tắt), nên ở đây chỉ kiểm tra tài khoản trả phí luôn qua.
test("requirePremium cho tài khoản trả phí đi tiếp", () => {
  let passed = false;
  requirePremium({ user: { subscription: { status: "sub" } } }, res(), () => { passed = true; });
  assert.ok(passed);
});

test("findUnmatched trả dòng gốc Edamam không parse được", () => {
  const data = { ingredients: [{ parsed: [{ weight: 200 }] }, { text: "?" }] };
  assert.deepEqual(findUnmatched(["200 g cơm", "1 g abc"], data), ["1 g abc"]);
});
test("findUnmatched: dòng parse ra rỗng cũng là chưa tính được", () => {
  const data = { ingredients: [
    { parsed: [] },
    { parsed: [{}] },
    { parsed: [{ weight: 0, nutrients: {} }] },
    { parsed: [{ weight: 5 }] },
    { parsed: [{ weight: 0, nutrients: { ENERC_KCAL: { quantity: 1 } } }] },
  ] };
  assert.deepEqual(findUnmatched(["a", "b", "c", "d", "e"], data), ["a", "b", "c"]);
});
test("findUnmatched trả null khi không kiểm tra được", () => {
  assert.equal(findUnmatched(["a"], {}), null);
  assert.equal(findUnmatched(["a"], undefined), null);
  assert.equal(findUnmatched(["a"], { ingredients: [{}, {}] }), null); // lệch số dòng
});
test("chỉ hoàn lượt khi lỗi từ phía nhà cung cấp AI", async (t) => {
  t.mock.method(console, "error", () => {});
  const fail = async (error) => {
    const r = res();
    await createRecognizeHandler(async () => { throw error; })({ file }, r);
    assert.equal(r.code, 502);
    return r.locals.refundQuota === true;
  };
  for (const status of [429, 500, 503]) {
    assert.equal(await fail(Object.assign(new Error("x"), { status })), true, `status=${status}`);
  }
  assert.equal(await fail(new Error("[GoogleGenerativeAI Error]: fetch failed")), true);
  assert.equal(await fail(Object.assign(new Error("bad image"), { status: 400 })), false);
  // Khóa API hoặc tên model sai là lỗi cấu hình của mình, không trừ lượt người dùng
  for (const status of [401, 403, 404]) {
    assert.equal(await fail(Object.assign(new Error("x"), { status })), true, `status=${status}`);
  }
  assert.equal(await fail(Object.assign(new Error("x"), { status: 400, errorDetails: [{ reason: "API_KEY_INVALID" }] })), true);
  assert.equal(await fail(Object.assign(new Error("[400] API_KEY_INVALID"), { status: 400 })), true);
  assert.equal(await fail(Object.assign(new Error("x"), { status: 400, errorDetails: [{ reason: "OTHER" }] })), false);
  assert.equal(await fail(new SyntaxError("Unexpected token")), false);
  assert.equal(await fail(new Error("Response was blocked due to SAFETY")), false);
});
test("nội dung ảnh phải khớp loại đã khai báo", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const check = (req) => {
    const r = res();
    let passed = false;
    checkImageBytes(req, r, () => { passed = true; });
    return { r, passed };
  };
  assert.equal(check({ file: { buffer: jpeg, mimetype: "image/jpeg" } }).passed, true);
  assert.equal(check({ file: { buffer: png, mimetype: "image/png" } }).passed, true);
  assert.equal(check({}).passed, true); // không có file: handler tự trả 400
  for (const [buffer, mimetype] of [
    [png, "image/jpeg"],
    [jpeg, "image/png"],
    [Buffer.from("rác"), "image/jpeg"],
    [png.subarray(0, 4), "image/png"],
    [Buffer.alloc(0), "image/jpeg"],
  ]) {
    const { r, passed } = check({ file: { buffer, mimetype } });
    assert.equal(passed, false);
    assert.equal(r.code, 400);
    assert.deepEqual(r.body, { success: false, error: "Vui lòng tải lên ảnh JPG hoặc PNG" });
  }
});
test("Gemini quá thời gian chờ thì hoàn lượt", async (t) => {
  t.mock.method(console, "error", () => {});
  const abortError = () => new DOMException("This operation was aborted", "AbortError");
  const model = new GoogleGenerativeAI("test-key").getGenerativeModel({ model: "test-model" });
  const hang = (signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(abortError())));
  // Hủy khi đang chờ header, và khi đang đọc nội dung trả về
  for (const fetchStub of [
    (url, { signal }) => hang(signal),
    async (url, { signal }) => ({ ok: true, json: () => hang(signal) }),
  ]) {
    t.mock.method(globalThis, "fetch", fetchStub);
    const r = res();
    await createRecognizeHandler(() => model.generateContent("x", { timeout: 5 }))({ file }, r);
    assert.equal(r.code, 502);
    assert.equal(r.locals.refundQuota, true);
  }
});
