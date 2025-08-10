const Message = require("../models/Message");

// Insert a message (UI + importer)
exports.insertMessage = async (req, res) => {
  try {
    const { wa_id, name, text, timestamp, msg_id } = req.body;
    if (!wa_id || !msg_id) {
      return res.status(400).json({ error: "wa_id and msg_id are required" });
    }

    const exists = await Message.findOne({ msg_id });
    if (exists) {
      return res.status(200).json({ message: "Message already exists" });
    }

    const doc = await Message.create({
      wa_id,
      name: name || "Unknown",
      text: text || "",
      timestamp: timestamp ? new Date(timestamp) : new Date(),
      msg_id, // default status = "sent" from schema
    });

    const io = req.app.get("io");
    io.emit("newMessage", doc);
    console.log("[emit] newMessage", doc.msg_id, doc.status);

    // ---- Auto-ack simulation ONLY for locally-sent messages ----
    if (String(msg_id).startsWith("local_")) {
      console.log("[auto-ack] scheduling for", msg_id);

      // delivered after ~0.8s
      setTimeout(async () => {
        try {
          const updated = await Message.findOneAndUpdate(
            { msg_id },
            { status: "delivered" },
            { new: true }
          );
          if (updated) {
            io.emit("statusUpdated", updated);
            console.log("[emit] statusUpdated", updated.msg_id, updated.status);
          }
        } catch (e) {
          console.log("[auto-ack] delivered error:", e.message);
        }
      }, 800);

      // read after ~2s
      setTimeout(async () => {
        try {
          const updated = await Message.findOneAndUpdate(
            { msg_id },
            { status: "read" },
            { new: true }
          );
          if (updated) {
            io.emit("statusUpdated", updated);
            console.log("[emit] statusUpdated", updated.msg_id, updated.status);
          }
        } catch (e) {
          console.log("[auto-ack] read error:", e.message);
        }
      }, 2000);
    }
    // ------------------------------------------------------------

    return res.status(201).json({ message: "Inserted & broadcasted" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
};

// Update status by id or meta_msg_id or msg_id
exports.updateStatus = async (req, res) => {
  try {
    const { msg_id, id, meta_msg_id, status } = req.body;
    const lookup = msg_id || id || meta_msg_id;
    if (!lookup || !status) {
      return res
        .status(400)
        .json({ error: "msg_id/id/meta_msg_id and status required" });
    }

    const updated = await Message.findOneAndUpdate(
      { msg_id: lookup },
      { status },
      { new: true }
    );
    if (!updated) {
      return res.status(404).json({ error: "Message not found" });
    }

    const io = req.app.get("io");
    io.emit("statusUpdated", updated);
    console.log("[emit] statusUpdated", updated.msg_id, updated.status);

    return res.status(200).json({ message: "Status updated" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
};

// All messages (sorted) – used by UI
exports.getAllMessages = async (req, res) => {
  try {
    const data = await Message.find({}).sort({ timestamp: 1 });
    return res.status(200).json(data);
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
};

// Get list of chats grouped by wa_id
exports.getChats = async (req, res) => {
  try {
    const pipeline = [
      { $sort: { timestamp: 1 } },
      {
        $group: {
          _id: "$wa_id",
          name: { $last: "$name" },
          lastMessage: { $last: "$text" },
          lastTimestamp: { $last: "$timestamp" },
        },
      },
      { $sort: { lastTimestamp: -1 } },
    ];
    const chats = await Message.aggregate(pipeline);
    return res.status(200).json(
      chats.map((c) => ({
        wa_id: c._id,
        name: c.name || "Unknown",
        lastMessage: c.lastMessage,
        lastTimestamp: c.lastTimestamp,
      }))
    );
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
};

// Messages for a given wa_id
exports.getMessagesByWaId = async (req, res) => {
  try {
    const { wa_id } = req.params;
    const data = await Message.find({ wa_id }).sort({ timestamp: 1 });
    return res.status(200).json(data);
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
};
