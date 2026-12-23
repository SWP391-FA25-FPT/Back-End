import { GoogleGenerativeAIAbortError } from "@google/generative-ai";
import { recognizeDish } from "../utils/visionService.js";

const SIGNATURES = {
  "image/jpeg": Buffer.from([0xff, 0xd8, 0xff]),
  "image/png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
};

// Mimetype do client khai báo, nên kiểm tra thêm byte đầu file trước khi tính lượt
export const checkImageBytes = (req, res, next) => {
  if (!req.file) return next(); // handler trả 400

  const signature = SIGNATURES[req.file.mimetype];
  if (signature && req.file.buffer.subarray(0, signature.length).equals(signature)) {
    return next();
  }
  res.status(400).json({
    success: false,
    error: "Vui lòng tải lên ảnh JPG hoặc PNG",
  });
};

// Lỗi không do ảnh của người dùng: quá tải, mạng, quá thời gian chờ, sai khóa hoặc sai tên model
export const isProviderError = (error) =>
  [401, 403, 404, 429].includes(error.status) ||
  error.status >= 500 ||
  (error.status === 400 &&
    `${error.message} ${JSON.stringify(error.errorDetails)}`.includes("API_KEY_INVALID")) ||
  // SDK ném AbortError riêng khi chờ header, còn khi đang đọc nội dung thì ném thẳng lỗi của fetch
  error instanceof GoogleGenerativeAIAbortError ||
  error.name === "AbortError" ||
  error.message?.includes("fetch failed");

/**
 * @desc    Nhận diện món ăn từ ảnh (chưa tính dinh dưỡng)
 * @route   POST /api/nutrition/vision
 * @access  Private, Premium
 */
export const createRecognizeHandler = (recognize = recognizeDish) => async (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      error: "Vui lòng tải lên ảnh JPG hoặc PNG",
    });
  }

  try {
    const result = await recognize(req.file.buffer, req.file.mimetype);
    res.status(200).json({ success: true, ...result });
  } catch (error) {
    console.error("Recognize dish error:", error);
    // Chỉ hoàn lượt khi lỗi do nhà cung cấp; ảnh hỏng hoặc bị chặn vẫn tính lượt
    if (isProviderError(error)) {
      res.locals.refundQuota = true;
    }
    res.status(502).json({
      success: false,
      error: "Không nhận diện được ảnh lúc này, vui lòng thử lại",
    });
  }
};
