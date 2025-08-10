const mongoose = require("mongoose");

const MessageSchema = new mongoose.Schema({
  wa_id: { type: String, index: true, required: true },
  name: { type: String, default: "Unknown" },
  text: { type: String, default: "" },
  timestamp: { type: Date, default: Date.now },
  status: { type: String, enum: ["sent", "delivered", "read"], default: "sent" },
  msg_id: { type: String, unique: true, required: true }
}, { timestamps: true });

MessageSchema.index({ wa_id: 1, timestamp: 1 });

// 👇 force the exact collection name required by the assignment
module.exports = mongoose.model("Message", MessageSchema, "processed_messages");
