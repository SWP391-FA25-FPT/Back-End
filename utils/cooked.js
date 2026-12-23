// Món trong ảnh là đồ đã nấu. Không ghi rõ thì Edamam tính như nguyên liệu sống
// (250 g cơm ra 900 kcal thay vì khoảng 325).
export function markCooked(line) {
  if (/\b(cooked|raw|fresh)\b/i.test(line)) return line;
  return line.replace(/^(\s*\d+(?:\.\d+)?\s*g\b\s*)/i, "$1cooked ");
}
