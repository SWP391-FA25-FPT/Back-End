import express from "express";
import multer from "multer";
import { calculateNutrition } from "../controllers/nutrition.controller.js";
import { checkImageBytes, createRecognizeHandler } from "../controllers/vision.controller.js";
import { createCalculateHandler, needsTranslation, parseItems } from "../controllers/visionCalc.controller.js";
import { protect, requirePremium } from "../middleware/auth.middleware.js";
import { createVisionQuota } from "../middleware/visionQuota.middleware.js";

const router = express.Router();

// Ảnh chỉ giữ trong RAM, không ghi đĩa hay Cloudinary
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 },
  fileFilter: (req, file, cb) =>
    cb(null, ["image/jpeg", "image/png"].includes(file.mimetype)),
}).single("image");

const uploadImage = (req, res, next) => {
  upload(req, res, (err) => {
    if (!err) return next();

    const tooLarge = err.code === "LIMIT_FILE_SIZE";
    res.status(tooLarge ? 413 : 400).json({
      success: false,
      error: tooLarge ? "Ảnh tối đa 10MB" : "Vui lòng tải lên ảnh JPG hoặc PNG",
    });
  });
};

// Route tính toán dinh dưỡng
router.post("/calc", calculateNutrition);

// Route nhận diện món ăn từ ảnh
router.post("/vision", protect, requirePremium, uploadImage, checkImageBytes, createVisionQuota(), createRecognizeHandler());

// Tính dinh dưỡng món từ ảnh; chỉ đếm lượt khi phải nhờ AI dịch dòng tự sửa
const translateQuota = createVisionQuota({
  counts: needsTranslation,
  bucket: "translate",
  limitEnv: "VISION_TRANSLATE_DAILY_LIMIT",
  defaultLimit: 30,
  limitMessage: "Bạn đã dùng hết lượt tính món tự sửa hôm nay, vui lòng quay lại vào ngày mai",
});
router.post("/vision/calc", protect, requirePremium, parseItems, translateQuota, createCalculateHandler());

export default router;

