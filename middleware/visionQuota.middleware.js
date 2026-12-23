import VisionUsage from "../models/VisionUsage.js";

const DEFAULT_LIMIT = 10;

export const vietnamDay = (date) =>
  new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

const readLimit = (value, fallback) =>
  /^\d+$/.test(value?.trim() ?? "") ? Number(value) : fallback;

export const mongoStore = (Model = VisionUsage) => ({
  async consume(userId, day, limit) {
    // limit 0: upsert vẫn sẽ tạo bản ghi count = 1, nên phải chặn trước
    if (limit <= 0) return false;

    // Thiếu unique index thì hạn mức bị vượt, nên chờ tạo xong (lỗi → 503)
    await Model.init();
    const filter = { userId, day, count: { $lt: limit } };
    const update = { $inc: { count: 1 } };
    try {
      await Model.updateOne(filter, update, { upsert: true });
      return true;
    } catch (error) {
      if (error.code !== 11000) throw error;
      // Bản ghi đã có: hết lượt, hoặc yêu cầu khác vừa tạo nó trước
      const { modifiedCount } = await Model.updateOne(filter, update);
      return modifiedCount === 1;
    }
  },

  async refund(userId, day) {
    await Model.updateOne({ userId, day, count: { $gt: 0 } }, { $inc: { count: -1 } });
  },
});

// Đặt sau bước upload: chỉ đếm khi đã có ảnh hợp lệ.
// Env được đọc theo từng yêu cầu vì server.js gọi dotenv.config() sau khi import routes.
export const createVisionQuota = ({
  store = mongoStore(),
  limit,
  unlimitedEmails,
  now = () => new Date(),
  // Mặc định đếm lượt phân tích ảnh; bucket khác được đếm riêng
  counts = (req) => Boolean(req.file),
  bucket = "",
  limitEnv = "VISION_DAILY_LIMIT",
  defaultLimit = DEFAULT_LIMIT,
  limitMessage = "Bạn đã dùng hết lượt phân tích ảnh hôm nay, vui lòng quay lại vào ngày mai",
} = {}) => async (req, res, next) => {
  if (!counts(req)) return next();

  const unlimited = (unlimitedEmails ?? process.env.VISION_UNLIMITED_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);
  // So khớp chính xác: User.email unique có phân biệt hoa thường
  if (unlimited.includes(req.user.email)) return next();

  const max = limit ?? readLimit(process.env[limitEnv], defaultLimit);
  const userId = req.user._id;
  const day = bucket ? `${vietnamDay(now())}:${bucket}` : vietnamDay(now());

  try {
    if (!(await store.consume(userId, day, max))) {
      return res.status(429).json({
        success: false,
        error: limitMessage,
        limit: max,
      });
    }
  } catch (error) {
    console.error("Vision quota error:", error);
    return res.status(503).json({
      success: false,
      error: "Không kiểm tra được lượt sử dụng, vui lòng thử lại",
    });
  }

  res.once("finish", () => {
    if (!res.locals.refundQuota) return;
    store
      .refund(userId, day)
      .catch((error) => console.error("Vision quota refund error:", error));
  });
  next();
};
