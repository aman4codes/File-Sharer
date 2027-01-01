import express from "express";
import cors from "cors";
import "dotenv/config";
import connectDB from "./config/db.js"
import imageRoutes from "./routes/image.routes.js";
import backupRoutes from "./routes/backup.routes.js";
import { createServer } from "http";
import { Server } from "socket.io";

import { registerSignaling } from "./socket/signaling.js";
import { startImageExpiryCleanup } from "./utils/imageExpiryCleanup.js";

const app = express();

const CLIENT_URL = process.env.CLIENT_URL?.replace(/\/+$/, "");

app.use(cors({
    origin: CLIENT_URL,
    credentials: true,
    methods: ["GET", "POST"]
}));
app.use(express.json());

await connectDB();
startImageExpiryCleanup();

const server = createServer(app);

const io = new Server(server, {
    cors: {
        origin: CLIENT_URL,
        credentials: true,
        methods: ["GET", "POST"]
    }
});

app.use("/api/images", imageRoutes);
app.use("/api/backups", backupRoutes);

app.get("/health", (req, res) => {
    res.status(200).json({
        status: "ok",
        message: "DropLink backend is running"
    });
});

app.get("/", (req, res) => {
    res.send("Server is On");
});

//register socket.io events
registerSignaling(io);

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
    console.log(`Server is started and running on port ${PORT}`);
})
