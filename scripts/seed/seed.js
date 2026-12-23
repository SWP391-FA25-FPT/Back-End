// Nạp công thức mẫu vào MongoDB (mặc định chỉ cho database local).
//   node scripts/seed/seed.js            nạp (xóa rồi ghi lại các công thức của user seed)
//   node scripts/seed/seed.js --dry-run  chỉ kiểm tra dữ liệu, không ghi
//   node scripts/seed/seed.js --clean    xóa dữ liệu seed
//   thêm --remote để chạy với database không phải local (chỉ nạp món Việt)
import "dotenv/config";
import { existsSync, readFileSync } from "node:fs";
import mongoose from "mongoose";
import Recipe from "../../models/Recipe.js";
import User from "../../models/User.model.js";

const SEED_EMAIL = "seed@metameal.local";
const IMAGE = "/seed-dish.svg"; // nằm trong Front-End/public
const args = process.argv.slice(2);

const uri = process.env.MONGODB_URI || "";
const isLocal = /^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(uri);
if (!isLocal && !args.includes("--remote")) {
  console.error("Dừng: MONGODB_URI không phải database local (thêm --remote nếu cố ý).");
  process.exit(1);
}

const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));

const fromVietnamese = (r) => {
  const [calories, protein, carbs, fat, fiber, sugar] = r.nutrition;
  return {
    ...r,
    nutrition: { calories, protein, carbs, fat, fiber, sugar },
    ingredients: r.ingredients.map((line) => {
      const [name, amount] = line.split("|");
      return { name, amount };
    }),
    steps: r.steps.map((description) => ({ description })),
  };
};

// Cột Ingredients là chuỗi kiểu list của Python: ['a', "b's"]
const parseList = (text) =>
  [...text.matchAll(/'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"/g)]
    .map((m) => (m[1] ?? m[2]).replace(/\\(['"\\])/g, "$1").trim())
    .filter(Boolean);

const QUANTITY =
  /^([\d¼½¾⅓⅔⅛⅜⅝⅞][\d¼½¾⅓⅔⅛⅜⅝⅞\s./–-]*(?:(?:cups?|tbsp\.?|tsp\.?|tablespoons?|teaspoons?|lbs?\.?|pounds?|oz\.?|ounces?|g|kg|ml|large|medium|small)\b\.?)?)\s*(.+)$/i;

const fromEnglish = (r) => ({
  name: r.Title.trim(),
  description: `${r.Title.trim()} (English sample recipe).`,
  servings: 4, // bộ dữ liệu gốc không có khẩu phần
  tags: ["English"], // không gắn tag bữa ăn, để không lọt vào kế hoạch bữa ăn
  ingredients: parseList(r.Ingredients).map((line) => {
    const m = line.match(QUANTITY);
    return m ? { name: m[2], amount: m[1].trim() } : { name: line, amount: "as needed" };
  }),
  steps: r.Instructions.split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((description) => ({ description })),
  tips: ["Source: Hieu-Pham/kaggle_food_recipes (CC BY-SA 3.0)."],
});

await mongoose.connect(uri, { serverSelectionTimeoutMS: isLocal ? 5000 : 15000 });
try {
  const { host, name } = mongoose.connection;
  console.log(`Database: ${name} @ ${host}`);
  let user = await User.findOne({ email: SEED_EMAIL });

  if (args.includes("--clean")) {
    if (user) {
      const { deletedCount } = await Recipe.deleteMany({ authorId: user._id });
      await user.deleteOne();
      console.log(`Đã xóa ${deletedCount} công thức seed và user seed.`);
    } else {
      console.log("Không có dữ liệu seed.");
    }
  } else {
    // Bộ tiếng Anh chỉ để thử tìm kiếm ở môi trường dev.
    const hasEnglish = isLocal && existsSync(new URL("./data/en.json", import.meta.url));
    const source = [
      ...read("./vn-recipes.json").map(fromVietnamese),
      ...(hasEnglish ? read("./data/en.json").map(fromEnglish) : []),
    ];
    if (isLocal && !hasEnglish) console.warn("Chưa có data/en.json, chỉ nạp món Việt (chạy fetch-en.js trước).");

    const dryRun = args.includes("--dry-run");
    const authorId = user?._id ?? new mongoose.Types.ObjectId();
    const docs = [];
    let skipped = 0;
    for (const data of source) {
      const doc = new Recipe({
        ...data,
        author: "Meta-Meal Demo",
        authorId,
        image: IMAGE,
        status: "published",
        publishedAt: new Date(),
        reactions: ["delicious", "love", "fire"].map((type) => ({ type, count: 0, users: [] })),
      });
      const incomplete = !doc.name || !doc.ingredients.length || !doc.steps.length;
      const invalid = incomplete || doc.validateSync();
      if (invalid) skipped += 1;
      else docs.push(doc);
    }
    console.log(`Hợp lệ: ${docs.length}, bỏ qua: ${skipped}`);

    if (!dryRun) {
      if (!user) {
        user = await User.create({ _id: authorId, email: SEED_EMAIL, name: "Meta-Meal Demo" });
      }
      await Recipe.deleteMany({ authorId: user._id });
      await Recipe.insertMany(docs);
      console.log(`Đã nạp. Tổng công thức trong DB: ${await Recipe.countDocuments()}`);
    }
  }
} finally {
  await mongoose.disconnect();
}
