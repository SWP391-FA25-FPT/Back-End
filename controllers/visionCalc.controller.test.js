import { test } from "node:test";
import assert from "node:assert/strict";
import { parseItems, needsTranslation, createCalculateHandler } from "./visionCalc.controller.js";
import { parseVisionResponse, translateNames } from "../utils/visionService.js";

const res = () => ({
  locals: {},
  code: 200,
  status(c) { this.code = c; return this; },
  json(b) { this.body = b; return this; },
});
const run = (body) => {
  const req = { body };
  const out = res();
  let passed = false;
  parseItems(req, out, () => { passed = true; });
  return { req, out, passed };
};
const totals = { calories: 100, unmatched: [], incomplete: false };

test("AI trả nameEn thì được giữ lại", () => {
  const r = parseVisionResponse(JSON.stringify({ isFood: true, items: [{ name: "cơm", nameEn: " white\nrice ", grams: 200 }] }));
  assert.deepEqual(r.items, [{ name: "cơm", nameEn: "white rice", grams: 200 }]);
});

test("parseItems chặn dữ liệu sai", () => {
  for (const body of [{}, { items: [] }, { items: [{ name: "", grams: 5 }] }, { items: [{ name: "a", grams: 0 }] },
    { items: [{ name: "a".repeat(101), grams: 5 }] }, { items: Array(31).fill({ name: "a", grams: 1 }) }]) {
    const { out, passed } = run(body);
    assert.equal(passed, false, JSON.stringify(body).slice(0, 60));
    assert.equal(out.code, 400);
  }
});

test("chỉ cần dịch khi có dòng thiếu nameEn", () => {
  assert.equal(needsTranslation(run({ items: [{ name: "cơm", nameEn: "rice", grams: 1 }] }).req), false);
  assert.equal(needsTranslation(run({ items: [{ name: "cơm", grams: 1 }] }).req), true);
});

test("đủ nameEn thì không gọi dịch, gửi Edamam dòng tiếng Anh đã nấu", async () => {
  let sent;
  const handler = createCalculateHandler({
    translate: () => assert.fail("không được dịch"),
    analyze: async (en, vn) => { sent = { en, vn }; return totals; },
  });
  const { req } = run({ items: [{ name: "cơm", nameEn: "white rice", grams: 250 }] });
  const out = res();
  await handler(req, out);
  assert.deepEqual(sent, { en: ["250g cooked white rice"], vn: ["250 g cơm"] });
  assert.deepEqual(out.body, { success: true, totals: { calories: 100 }, unmatched: [], incomplete: false });
});

test("chỉ dịch dòng thiếu, giữ đúng thứ tự", async () => {
  let asked, sent;
  const handler = createCalculateHandler({
    translate: async (names) => { asked = names; return ["fried egg"]; },
    analyze: async (en) => { sent = en; return totals; },
  });
  const { req } = run({ items: [{ name: "cơm", nameEn: "rice", grams: 1 }, { name: "trứng ốp la", grams: 50 }] });
  await handler(req, res());
  assert.deepEqual(asked, ["trứng ốp la"]);
  assert.deepEqual(sent, ["1g cooked rice", "50g cooked fried egg"]);
});

test("AI dịch lỗi do nhà cung cấp thì 502 và hoàn lượt", async () => {
  const handler = createCalculateHandler({
    translate: async () => { throw Object.assign(new Error("x"), { status: 429 }); },
    analyze: async () => totals,
  });
  const out = res();
  await handler(run({ items: [{ name: "cơm", grams: 1 }] }).req, out);
  assert.equal(out.code, 502);
  assert.equal(out.locals.refundQuota, true);
});

test("translateNames đòi đủ số tên", async () => {
  const model = (names) => ({ generateContent: async () => ({ response: { text: () => JSON.stringify({ names }) } }) });
  assert.deepEqual(await translateNames(["a", "b"], model([" x\ny ", "z"])), ["x y", "z"]);
  await assert.rejects(translateNames(["a", "b"], model(["x"])));
  await assert.rejects(translateNames(["a"], model([""])));
});
