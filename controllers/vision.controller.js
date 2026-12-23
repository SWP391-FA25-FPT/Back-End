import { recognizeDish } from "../utils/visionService.js";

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
    res.status(502).json({
      success: false,
      error: "Không nhận diện được ảnh lúc này, vui lòng thử lại",
    });
  }
};
