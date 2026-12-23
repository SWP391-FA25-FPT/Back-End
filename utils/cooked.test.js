import { test } from "node:test";
import assert from "node:assert/strict";
import { markCooked } from "./cooked.js";

test("thêm 'cooked' sau số gram để Edamam không tính như đồ sống", () => {
  assert.equal(markCooked("250g white rice"), "250g cooked white rice");
  assert.equal(markCooked("50 g fried eggs"), "50 g cooked fried eggs");
});
test("giữ nguyên dòng đã nói rõ sống/chín, hoặc không có số gram", () => {
  for (const line of ["100g raw vegetables", "100 g fresh herbs", "200g cooked rice", "a pinch of salt"]) {
    assert.equal(markCooked(line), line);
  }
});
