/**
 * Các dòng gốc mà Edamam không parse được (tổng dinh dưỡng sẽ thiếu chúng).
 * data.ingredients khớp với inputs theo thứ tự; lệch số dòng thì không đoán.
 */
export function findUnmatched(inputs, data) {
  const parsed = data?.ingredients;
  if (!Array.isArray(parsed) || parsed.length !== inputs.length) return [];
  return inputs.filter((_, i) => !parsed[i]?.parsed?.length);
}
