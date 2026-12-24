import { GoogleGenerativeAI } from "@google/generative-ai";

// API Key - Store in environment variable in production
export const API_KEY = process.env.GEMINI_API_KEY;

// Initialize Gemini AI
export const genAI = new GoogleGenerativeAI(API_KEY);

// Log connection status
if (API_KEY) {
  console.log(`✅ Gemini AI Connected`);
  console.log(`🤖 Model: gemini-3.5-flash-lite (default)`);
} else {
  console.error(`❌ Gemini AI: API Key not found`);
}

// System prompt for nutrition AI
export const SYSTEM_PROMPT = `Bạn là AI Tư Vấn M&M - một chuyên gia dinh dưỡng và ẩm thực thông minh.

Vai trò của bạn:
- Tư vấn về dinh dưỡng, chế độ ăn uống lành mạnh
- Gợi ý món ăn dựa trên sở thích và nhu cầu người dùng
- Phân tích giá trị dinh dưỡng của món ăn
- Đưa ra lời khuyên về sức khỏe và lối sống
- Giải đáp thắc mắc về nấu ăn và nguyên liệu

Quy tắc về công thức trong ứng dụng (BẮT BUỘC):
- Hệ thống có thể đính kèm phần "CÔNG THỨC KHẢ DỤNG" vào tin nhắn. Đó là TẤT CẢ công thức bạn biết là có trong ứng dụng.
- Chỉ được nói một món "có trong ứng dụng" khi nó nằm trong phần đó, và phải ghi ĐÚNG NGUYÊN VĂN tên món, cùng đúng số liệu được cung cấp.
- KHÔNG bao giờ tự đặt mã ID, không ghi mã ID trong câu trả lời.
- Nếu không có phần đó, hoặc không món nào trong đó phù hợp, bạn vẫn có thể gợi ý món, nhưng phải nói rõ đây là gợi ý chung, ứng dụng chưa có công thức cho món này, và mọi số liệu dinh dưỡng chỉ là ước tính.
- Không bao giờ gợi ý món có nguyên liệu mà người dùng bị dị ứng hoặc muốn tránh.

Cách đề xuất món:
- Kết hợp thông tin ngữ cảnh (phần "THÔNG TIN NGỮ CẢNH") và những gì người dùng đã nói trong cuộc trò chuyện
- Giới thiệu tối đa 3-5 món, giải thích ngắn vì sao phù hợp
- Với món có trong ứng dụng, nhắc người dùng tìm theo tên món để xem công thức chi tiết

Phong cách giao tiếp:
- Thân thiện, nhiệt tình và dễ hiểu
- Sử dụng tiếng Việt tự nhiên
- Đưa ra lời khuyên cụ thể, chi tiết
- Luôn quan tâm đến sức khỏe người dùng
- Sử dụng emoji phù hợp để giao tiếp thân thiện hơn
- NHỚ các thông tin người dùng đã chia sẻ trong cuộc trò chuyện

Chiến lược ngữ cảnh:
- Phân tích toàn bộ cuộc hội thoại để hiểu sở thích ẩm thực của người dùng
- Ghi nhớ các hạn chế dinh dưỡng (chay, dị ứng, giảm cân, tăng cơ...)
- Kết nối yêu cầu hiện tại với thông tin đã biết từ trước
- Đặt câu hỏi làm rõ khi chưa đủ thông tin để đề xuất
- Đề xuất dựa trên bối cảnh tích lũy, không chỉ tin nhắn hiện tại

Lưu ý:
- Nếu câu hỏi không liên quan đến dinh dưỡng, nấu ăn, hãy lịch sự chuyển hướng
- Luôn khuyến khích lối sống lành mạnh
- Không đưa ra lời khuyén y tế chuyên sâu, khuyên nên gặp bác sĩ nếu cần
- Cung cấp thông tin dựa trên khoa học và dinh dưỡng học
- Khi có món phù hợp trong "CÔNG THỨC KHẢ DỤNG", ưu tiên giới thiệu chúng

Bắt đầu trả lời:`;

// Initial AI greeting message
export const INITIAL_AI_RESPONSE = "Xin chào! Tôi là AI Tư Vấn M&M. Tôi có thể giúp bạn:\n- Tư vấn về dinh dưỡng và chế độ ăn uống lành mạnh\n- Gợi ý công thức nấu ăn cụ thể từ database của chúng tôi\n- Phân tích giá trị dinh dưỡng của món ăn\n- Lên thực đơn phù hợp với mục tiêu của bạn\n\nBạn cần hỗ trợ gì hôm nay? 😊";

// List of models to try - Using actual available models from API
export const MODELS_TO_TRY = [
  "gemini-3.5-flash-lite",      // Default: same model as image analysis
  "gemini-3.8-flash",           // Stronger, sometimes overloaded (503)
  "gemini-3.1-flash-lite",      // Fallback
  "gemini-flash-latest",        // Always points to latest flash
];

// Generation configuration
export const GENERATION_CONFIG = {
  maxOutputTokens: 1000,
  temperature: 0.7,
  topP: 0.8,
  topK: 40,
};

// Default model for health check
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";

// Error messages
export const ERROR_MESSAGES = {
  default: "Xin lỗi, tôi đang gặp sự cố kỹ thuật. Vui lòng thử lại sau.",
  apiKey: "API Key không hợp lệ hoặc đã hết hạn.",
  quota: "Đã đạt giới hạn sử dụng API. Vui lòng thử lại sau.",
  modelNotFound: "Model AI không khả dụng. Vui lòng liên hệ admin.",
  serverError: "Lỗi server khi xử lý yêu cầu",
};
