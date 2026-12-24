import jwt from "jsonwebtoken";
import User from "../models/User.model.js";

// Socket.IO middleware: danh tính lấy từ JWT, không tin userId do client gửi.
export const socketAuth = async (socket, next) => {
  try {
    const { id } = jwt.verify(
      socket.handshake.auth?.token,
      process.env.JWT_SECRET || "default-secret"
    );
    const user = await User.findById(id).select("banned");
    if (!user || user.banned) throw new Error("User is not allowed");
    socket.data.userId = String(id);
    next();
  } catch {
    next(new Error("Unauthorized"));
  }
};
