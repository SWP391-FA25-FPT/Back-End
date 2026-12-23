import mongoose from "mongoose";

// Số lượt nhận diện ảnh của mỗi người trong một ngày (giờ Việt Nam)
const VisionUsageSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  day: { type: String, required: true }, // "YYYY-MM-DD"
  count: { type: Number, default: 0 },
});

// Bắt buộc unique: nhờ đó hạn mức không bị vượt khi nhiều yêu cầu cùng lúc
VisionUsageSchema.index({ userId: 1, day: 1 }, { unique: true });

const VisionUsage =
  mongoose.models.VisionUsage || mongoose.model("VisionUsage", VisionUsageSchema);

export default VisionUsage;
