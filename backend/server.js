import express from "express";
import cors from "cors";
import "dotenv/config";
import connectDB from "./config/db.js"
import imageRoutes from "./routes/image.routes.js";
import { createServer } from "http";
import { Server } from "socket.io";

import { registerSignaling } from "./socket/signaling.js";

const app = express();

app.use(cors({
    origin: process.env.CLIENT_URL
}));
app.use(express.json());

connectDB();

const server = createServer(app);

const io = new Server(server, {
    cors: {
        origin: process.env.CLIENT_URL,
        methods: ["GET", "POST"]
    }
});

app.use("/api/images", imageRoutes);

app.get("/", (req, res) => {
    res.send("Server is On");
});

//register socket.io events
registerSignaling(io);

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
    console.log(`Server is started and running on port ${PORT}`);
})