import { isProviderError } from "./vision.controller.js";
import { markCooked } from "../utils/cooked.js";
import { analyzeNutritionEN } from "../utils/nutritionService.js";
import { oneLine, translateNames } from "../utils/visionService.js";

const MAX_ITEMS = 30;
const MAX_NAME = 100;

const failed = (res, code, error) => res.status(code).json({ success: false, error });

// Chạy trước bước đếm lượt: dữ liệu sai thì không tốn lượt
export const parseItems = (req, res, next) => {
  const raw = req.body?.items;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_ITEMS) {
    return failed(res, 400, `Vui lòng cung cấp từ 1 đến ${MAX_ITEMS} nguyên liệu`);
  }
  const items = raw.map((item) => ({
    name: oneLine(item?.name),
    nameEn: oneLine(item?.nameEn),
    grams: Number(item?.grams),
  }));
  const valid = items.every(
    ({ name, nameEn, grams }) =>
      name && name.length <= MAX_NAME && nameEn.length <= MAX_NAME && Number.isFinite(grams) && grams > 0,
  );
  if (!valid) return failed(res, 400, "Nguyên liệu không hợp lệ");
  req.items = items;
  next();
};

export const needsTranslation = (req) => req.items.some((item) => !item.nameEn);

/**
 * @desc    Tính dinh dưỡng cho món nhận diện từ ảnh. Tên tiếng Anh do AI trả,
 *          dòng người dùng tự sửa thì nhờ AI dịch (không qua Google Dịch)
 * @route   POST /api/nutrition/vision/calc
 * @access  Private, Premium
 */
export const createCalculateHandler = ({
  translate = translateNames,
  analyze = analyzeNutritionEN,
} = {}) => async (req, res) => {
  const { items } = req;
  const missing = items.filter((item) => !item.nameEn);
  if (missing.length) {
    try {
      const names = await translate(missing.map((item) => item.name));
      missing.forEach((item, i) => { item.nameEn = names[i]; });
    } catch (error) {
      console.error("Translate ingredients error:", error);
      if (isProviderError(error)) res.locals.refundQuota = true;
      return failed(res, 502, "Không dịch được nguyên liệu lúc này, vui lòng thử lại");
    }
  }

  const nutrition = await analyze(
    items.map((item) => markCooked(`${item.grams}g ${item.nameEn}`)),
    items.map((item) => `${item.grams} g ${item.name}`),
  );
  if (!nutrition) return res.status(200).json({ success: true, totals: null });

  const { unmatched, incomplete, ...totals } = nutrition;
  res.status(200).json({ success: true, totals, unmatched, incomplete });
};
