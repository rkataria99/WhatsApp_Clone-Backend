const express = require("express");
const router = express.Router();
const {
  insertMessage,
  updateStatus,
  getAllMessages,
  getChats,
  getMessagesByWaId
} = require("../controllers/messageController");

router.get("/", getAllMessages);
router.get("/chats", getChats);
router.get("/chat/:wa_id", getMessagesByWaId);
router.post("/insert", insertMessage);
router.post("/status", updateStatus);

module.exports = router;
