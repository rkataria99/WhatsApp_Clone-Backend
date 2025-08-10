// server.js
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const http = require("http");
const { Server } = require("socket.io");
require("dotenv").config();

const app = express();

const allowedOrigins = [
  process.env.FRONTEND_URL,      
  "http://localhost:5173",       // Vite dev
  "http://localhost:3000"        // CRA dev
].filter(Boolean);

// Allow Vercel preview deployments
const vercelPreviewRegex = /^https:\/\/.*\.vercel\.app$/;

app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true); // server-to-server/curl/postman
    if (allowedOrigins.includes(origin) || vercelPreviewRegex.test(origin)) {
      return cb(null, true);
    }
    return cb(new Error("Not allowed by CORS"), false);
  },
  credentials: true
}));

app.use(express.json());

//render health check
app.get("/healthz", (_req, res) => res.status(200).send("ok"));

//HTTP server + Socket.IO 
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    // Socket.IO also supports function
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      if (allowedOrigins.includes(origin) || vercelPreviewRegex.test(origin)) {
        return cb(null, true);
      }
      return cb(new Error("Not allowed by CORS (WS)"), false);
    },
    methods: ["GET", "POST"],
    credentials: true
  }
});

io.on("connection", (socket) => {
  console.log("Socket connected:", socket.id);
  socket.on("disconnect", () => console.log("Socket disconnected:", socket.id));
});

// Make io available in routes if needed
app.set("io", io);

const messageRoutes = require("./routes/messages");
app.use("/api/messages", messageRoutes);

//DB + start
const PORT = process.env.PORT || 5000;

mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log("MongoDB connected", mongoose.connection.db.databaseName);
    server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch((err) => console.error("MongoDB error:", err.message));

//Graceful shutdown (Render)
process.on("SIGTERM", () => {
  console.log("SIGTERM received. Shutting down HTTP server…");
  server.close(() => {
    console.log("HTTP server closed.");
    process.exit(0);
  });
});
