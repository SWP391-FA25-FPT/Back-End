import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createVisionQuota, mongoStore, vietnamDay } from "./visionQuota.middleware.js";
import VisionUsage from "../models/VisionUsage.js";

const memoryStore = () => {
  const counts = new Map();
  return {
    counts,
    async consume(userId, day, limit) {
      const key = `${userId}|${day}`;
      const used = counts.get(key) ?? 0;
      if (used >= limit) return false;
      counts.set(key, used + 1);
      return true;
    },
    async refund(userId, day) {
      const key = `${userId}|${day}`;
      counts.set(key, counts.get(key) - 1);
    },
  };
};

const user = { _id: "u1", email: "user@example.com" };

// Chạy middleware một lần; `status` và `refund` là kết quả của handler phía sau
const run = async (quota, { req = { user, file: {} }, status = 200, refund } = {}) => {
  const res = new EventEmitter();
  res.statusCode = 200;
  res.locals = {};
  res.status = (code) => ((res.statusCode = code), res);
  res.json = (body) => ((res.body = body), res);
  let passed = false;
  await quota(req, res, () => {
    passed = true;
    res.statusCode = status;
    res.locals.refundQuota = refund;
  });
  res.emit("finish");
  return { res, passed };
};

const withEnv = async (vars, fn) => {
  const old = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  const set = (entries) => {
    for (const [k, v] of Object.entries(entries)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  set(vars);
  try {
    await fn();
  } finally {
    set(old);
  }
};

test("vietnamDay tính theo giờ Việt Nam", () => {
  assert.equal(vietnamDay(new Date("2026-12-23T17:30:00Z")), "2026-12-24");
  assert.equal(vietnamDay(new Date("2026-12-23T16:59:59Z")), "2026-12-23");
});

test("lượt thứ limit+1 bị 429", async () => {
  const quota = createVisionQuota({ store: memoryStore(), limit: 2, unlimitedEmails: "" });
  assert.equal((await run(quota)).passed, true);
  assert.equal((await run(quota)).passed, true);
  const { res, passed } = await run(quota);
  assert.equal(passed, false);
  assert.equal(res.statusCode, 429);
  assert.deepEqual(res.body, {
    success: false,
    error: "Bạn đã dùng hết lượt phân tích ảnh hôm nay, vui lòng quay lại vào ngày mai",
    limit: 2,
  });
});

test("ngày mới được dùng lại", async () => {
  let time = new Date("2026-12-23T16:00:00Z");
  const quota = createVisionQuota({ store: memoryStore(), limit: 1, unlimitedEmails: "", now: () => time });
  assert.equal((await run(quota)).passed, true);
  assert.equal((await run(quota)).passed, false);
  time = new Date("2026-12-23T17:00:00Z");
  assert.equal((await run(quota)).passed, true);
});

test("email QA khớp chính xác thì không bị giới hạn và không bị đếm", async () => {
  const store = memoryStore();
  const quota = createVisionQuota({ store, limit: 0, unlimitedEmails: "a@x.com , QA@x.com," });
  const req = { user: { _id: "q", email: "QA@x.com" }, file: {} };
  assert.equal((await run(quota, { req })).passed, true);
  assert.equal(store.counts.size, 0);
});

test("email QA khác hoa thường vẫn bị đếm", async () => {
  const store = memoryStore();
  const quota = createVisionQuota({ store, limit: 1, unlimitedEmails: "qa@x.com" });
  const req = { user: { _id: "q", email: "QA@x.com" }, file: {} };
  assert.equal((await run(quota, { req })).passed, true);
  assert.deepEqual([...store.counts.values()], [1]);
  assert.equal((await run(quota, { req })).res.statusCode, 429);
});

test("limit 0 chặn người thường", async () => {
  const quota = createVisionQuota({ store: memoryStore(), limit: 0, unlimitedEmails: "" });
  const { res, passed } = await run(quota);
  assert.equal(passed, false);
  assert.equal(res.statusCode, 429);
});

test("env thiếu hoặc sai thì limit 10", async () => {
  for (const value of [undefined, "", "abc", "-1", "2.5"]) {
    await withEnv({ VISION_DAILY_LIMIT: value, VISION_UNLIMITED_EMAILS: undefined }, async () => {
      const quota = createVisionQuota({ store: memoryStore() });
      for (let i = 0; i < 10; i++) assert.equal((await run(quota)).passed, true, `env=${value}`);
      assert.equal((await run(quota)).res.body.limit, 10, `env=${value}`);
    });
  }
});

test("env đặt sau khi tạo middleware vẫn có hiệu lực (dotenv chạy sau import)", async () => {
  await withEnv({ VISION_DAILY_LIMIT: undefined, VISION_UNLIMITED_EMAILS: undefined }, async () => {
    const quota = createVisionQuota({ store: memoryStore() });
    process.env.VISION_DAILY_LIMIT = "0";
    assert.equal((await run(quota)).res.statusCode, 429);
    process.env.VISION_UNLIMITED_EMAILS = user.email;
    assert.equal((await run(quota)).passed, true);
  });
});

test("không có file thì không tính lượt", async () => {
  const store = memoryStore();
  const quota = createVisionQuota({ store, limit: 1, unlimitedEmails: "" });
  assert.equal((await run(quota, { req: { user }, status: 400 })).passed, true);
  assert.equal(store.counts.size, 0);
});

test("chỉ hoàn lượt khi res.locals.refundQuota là true", async () => {
  const store = memoryStore();
  const quota = createVisionQuota({ store, limit: 5, unlimitedEmails: "" });
  await run(quota, { status: 502, refund: true });
  assert.deepEqual([...store.counts.values()], [0]);
  await run(quota, { status: 502 });
  await run(quota, { status: 500 });
  await run(quota, { status: 200 });
  assert.deepEqual([...store.counts.values()], [3]);
});

test("hoàn lượt đúng ngày đã trừ, lỗi khi hoàn không làm sập", async (t) => {
  t.mock.method(console, "error", () => {});
  let time = new Date("2026-12-23T16:59:00Z");
  const days = [];
  const store = {
    consume: async () => true,
    refund: async (userId, day) => {
      days.push(day);
      throw new Error("db down");
    },
  };
  const quota = createVisionQuota({ store, limit: 1, unlimitedEmails: "", now: () => time });
  const res = new EventEmitter();
  res.statusCode = 200;
  res.locals = {};
  await quota({ user, file: {} }, res, () => {});
  time = new Date("2026-12-23T17:01:00Z");
  res.locals.refundQuota = true;
  res.emit("finish");
  await new Promise(setImmediate);
  assert.deepEqual(days, ["2026-12-23"]);
  assert.equal(console.error.mock.callCount(), 1);
});

test("store ném lỗi thì 503 và không gọi next", async (t) => {
  t.mock.method(console, "error", () => {});
  const store = { consume: async () => { throw new Error("db down"); }, refund: async () => {} };
  const quota = createVisionQuota({ store, limit: 1, unlimitedEmails: "" });
  const { res, passed } = await run(quota);
  assert.equal(passed, false);
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, { success: false, error: "Không kiểm tra được lượt sử dụng, vui lòng thử lại" });
});

// Model giả: mỗi lần gọi updateOne lấy một kết quả trong hàng đợi
const fakeModel = (...results) => {
  const calls = [];
  return {
    calls,
    async init() {},
    async updateOne(...args) {
      calls.push(args);
      const result = results.shift();
      if (result instanceof Error) throw result;
      return result;
    },
  };
};
const duplicate = () => Object.assign(new Error("E11000 duplicate key"), { code: 11000 });

test("mongoStore tăng nguyên tử có điều kiện count < limit", async () => {
  const Model = fakeModel({ upsertedCount: 1 });
  assert.equal(await mongoStore(Model).consume("u1", "2026-12-23", 3), true);
  assert.deepEqual(Model.calls, [[
    { userId: "u1", day: "2026-12-23", count: { $lt: 3 } },
    { $inc: { count: 1 } },
    { upsert: true },
  ]]);
});

test("mongoStore gặp 11000: hết lượt trả false, còn lượt trả true", async () => {
  const full = fakeModel(duplicate(), { modifiedCount: 0 });
  assert.equal(await mongoStore(full).consume("u1", "d", 3), false);
  const free = fakeModel(duplicate(), { modifiedCount: 1 });
  assert.equal(await mongoStore(free).consume("u1", "d", 3), true);
  assert.equal(free.calls[1][2], undefined);
});

test("mongoStore: limit 0 không tạo bản ghi, lỗi khác được ném ra", async () => {
  const unused = fakeModel();
  assert.equal(await mongoStore(unused).consume("u1", "d", 0), false);
  assert.equal(unused.calls.length, 0);
  await assert.rejects(mongoStore(fakeModel(new Error("boom"))).consume("u1", "d", 1), /boom/);
});

test("mongoStore.refund không trừ xuống dưới 0", async () => {
  const Model = fakeModel({ modifiedCount: 1 });
  await mongoStore(Model).refund("u1", "d");
  assert.deepEqual(Model.calls, [[{ userId: "u1", day: "d", count: { $gt: 0 } }, { $inc: { count: -1 } }]]);
});

test("mongoStore chờ index xong mới đếm, lỗi tạo index được ném ra", async () => {
  const order = [];
  const Model = {
    init: async () => { await new Promise(setImmediate); order.push("init"); },
    updateOne: async () => { order.push("update"); },
  };
  await mongoStore(Model).consume("u1", "d", 1);
  assert.deepEqual(order, ["init", "update"]);

  const broken = fakeModel({});
  broken.init = async () => { throw new Error("index build failed"); };
  await assert.rejects(mongoStore(broken).consume("u1", "d", 1), /index build failed/);
  assert.equal(broken.calls.length, 0);
});

test("VisionUsage có unique index {userId, day}", () => {
  assert.ok(
    VisionUsage.schema.indexes().some(
      ([keys, options]) => JSON.stringify(keys) === '{"userId":1,"day":1}' && options.unique === true,
    ),
  );
});

test("bucket riêng đếm bằng khóa ngày riêng và bỏ qua khi không cần", async () => {
  const calls = [];
  const store = { consume: async (...args) => { calls.push(args); return true; }, refund: async () => {} };
  const quota = createVisionQuota({
    store, limit: 5, unlimitedEmails: "", bucket: "translate",
    counts: (req) => req.needs, now: () => new Date("2026-12-23T01:00:00Z"),
  });
  const res = { once() {}, locals: {} };
  let passed = 0;
  await quota({ needs: false, user: { _id: "u", email: "a@b.c" } }, res, () => passed++);
  await quota({ needs: true, user: { _id: "u", email: "a@b.c" } }, res, () => passed++);
  assert.equal(passed, 2);
  assert.deepEqual(calls, [["u", "2026-12-23:translate", 5]]);
});
