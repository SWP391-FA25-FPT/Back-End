// Chặn Mongo operator injection: client gửi { "$ne": null } vào chỗ đáng lẽ là chuỗi.
const hasOperator = (value) =>
  value !== null &&
  typeof value === "object" &&
  Object.entries(value).some(([key, child]) => key.startsWith("$") || hasOperator(child));

const reject = (res) =>
  res.status(400).json({ success: false, error: "Dữ liệu gửi lên không hợp lệ" });

export const rejectOperators = (req, res, next) =>
  hasOperator(req.body) || hasOperator(req.query) ? reject(res) : next();

// Các route đăng nhập: mọi trường đều phải là chuỗi (mảng cũng bị Mongoose hiểu thành $in).
export const stringFieldsOnly = (req, res, next) =>
  Object.values(req.body ?? {}).every((value) => typeof value === "string") ? next() : reject(res);
