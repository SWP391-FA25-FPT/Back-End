/**
 * Các dòng gốc mà Edamam không parse được (tổng dinh dưỡng sẽ thiếu chúng).
 * data.ingredients khớp với inputs theo thứ tự.
 * Trả null khi không kiểm tra được (thiếu mảng hoặc lệch số dòng).
 */
export function findUnmatched(inputs, data) {
  const parsed = data?.ingredients;
  if (!Array.isArray(parsed) || parsed.length !== inputs.length) return null;
  return inputs.filter((_, i) => {
    const match = parsed[i]?.parsed?.[0];
    return !(match?.weight > 0 || Object.keys(match?.nutrients ?? {}).length > 0);
  });
}
