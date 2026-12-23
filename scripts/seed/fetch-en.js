// Tải một phần bộ công thức tiếng Anh (chỉ dùng cho môi trường dev).
// Nguồn: https://huggingface.co/datasets/Hieu-Pham/kaggle_food_recipes (CC BY-SA 3.0 theo trang đăng)
import { mkdirSync, writeFileSync } from "node:fs";

const TOTAL = Number(process.argv[2]) || 300;
const out = new URL("./data/en.json", import.meta.url);
const rows = [];

for (let offset = 0; rows.length < TOTAL; offset += 100) {
  const url =
    "https://datasets-server.huggingface.co/rows?dataset=Hieu-Pham%2Fkaggle_food_recipes" +
    `&config=default&split=train&offset=${offset}&length=100`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ở offset ${offset}`);
  const page = (await res.json()).rows;
  if (!page.length) break;
  rows.push(
    ...page
      .map((r) => r.row)
      .filter((r) => r.Title && r.Ingredients && r.Instructions)
  );
}

mkdirSync(new URL("./data/", import.meta.url), { recursive: true });
writeFileSync(out, JSON.stringify(rows.slice(0, TOTAL)));
console.log(`Đã lưu ${Math.min(rows.length, TOTAL)} công thức vào scripts/seed/data/en.json`);
