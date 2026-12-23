import { test } from "node:test";
import assert from "node:assert/strict";
import { parseVisionResponse, recognizeDish } from "./visionService.js";

const ok = { isFood: true, dishName: "Cơm tấm", confidence: 82, items: [{ name: "cơm trắng", grams: 250 }] };

test("đọc JSON thường và JSON bọc code fence", () => {
  assert.deepEqual(parseVisionResponse(JSON.stringify(ok)), ok);
  assert.deepEqual(parseVisionResponse("```json\n" + JSON.stringify(ok) + "\n```"), ok);
});
test("bỏ dòng thiếu tên hoặc gram không dương, làm tròn gram, kẹp confidence 0-100", () => {
  const r = parseVisionResponse(JSON.stringify({ ...ok, confidence: 140, items: [
    { name: " sườn ", grams: 120.6 }, { name: "", grams: 50 }, { name: "trứng", grams: -1 }, { name: "rau", grams: "abc" },
  ] }));
  assert.equal(r.confidence, 100);
  assert.deepEqual(r.items, [{ name: "sườn", grams: 121 }]);
});
test("nhận gram dạng chuỗi số, gộp khoảng trắng trong tên", () => {
  const r = parseVisionResponse(JSON.stringify({ ...ok, items: [
    { name: " cơm\n  trắng ", grams: "200" }, { name: "rau", grams: "abc" }, { name: "canh", grams: "" }, { name: "cá", grams: true },
  ] }));
  assert.deepEqual(r.items, [{ name: "cơm trắng", grams: 200 }]);
});
test("không phải đồ ăn thì items rỗng", () => {
  const r = parseVisionResponse(JSON.stringify({ ...ok, isFood: false }));
  assert.equal(r.isFood, false);
  assert.deepEqual(r.items, []);
});
test("JSON hỏng thì ném lỗi", () => {
  assert.throws(() => parseVisionResponse("xin lỗi"));
});
test("gửi ảnh dạng inlineData base64", async () => {
  let parts, options;
  const model = { generateContent: async (p, o) => { parts = p; options = o; return { response: { text: () => JSON.stringify(ok) } }; } };
  await recognizeDish(Buffer.from("abc"), "image/png", model);
  assert.deepEqual(parts[1], { inlineData: { data: "YWJj", mimeType: "image/png" } });
  assert.deepEqual(options, { timeout: 30000 });
});
