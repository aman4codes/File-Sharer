import { randomInt } from "crypto"
import userUpload from "../models/user.upload.model.js";

const sessions = new Map();

const generatePin = () => {
    let pin;

    do {
        pin = String(randomInt(100000, 1000000));
    } while (sessions.has(pin));

    return pin;
}

export const registerSignaling = (io) => {


    io.on("connection", (socket) => {
        console.log("Socket connected", socket.id);

        // 1. Sender creates a room
        socket.on("create-room", async (backupPin, callback) => {
            let backup;
            try {
                if (typeof backupPin === "string" && /^\d{8}$/.test(backupPin)) {
                    backup = await userUpload.findOne({ pin: backupPin, expiresAt: { $gt: new Date() } });
                }
            } catch {
                return callback({ success: false, message: "Could not check cloud backup" });
            }
            if (!backup) return callback({ success: false, message: "Prepare a cloud backup first" });
            const pin = generatePin();

            const session = {
                pin,
                senderId: socket.id,
                receiverId: null,
                expiresAt: Math.min(Date.now() + 10 * 60 * 1000, backup.expiresAt.getTime()),
                backupPin
            };

            sessions.set(pin, session);
            session.expiryTimer = setTimeout(() => {
                if (sessions.get(pin) !== session) return;
                sessions.delete(pin);
                io.to(pin).emit("room-expired");
                io.in(pin).socketsLeave(pin);
            }, Math.max(0, session.expiresAt - Date.now()));
            session.expiryTimer.unref();

            socket.data.role = "sender";
            socket.data.pin = pin;

            socket.join(pin);

            callback({
                success: true, pin, expiresAt: session.expiresAt
            });

            console.log("Room created : ", pin);
        });

        // 2. Receiver joins using PIN
        socket.on("join-room", (pin, callback) => {

            const session = sessions.get(pin);

            if (!session || session.expiresAt < Date.now()) {
                sessions.delete(pin);

                return callback({
                    success: false,
                    message: "Invalid or expired PIN"
                });
            }

            if (session.receiverId) {
                return callback({
                    success: false,
                    message: "Room is already Occupied"
                });
            }

            session.receiverId = socket.id;

            socket.data.role = "receiver";
            socket.data.pin = pin;

            socket.join(pin);

            callback({
                success: true,
                backupPin: session.backupPin,
                message: "Joined Successfully"
            });

            //notify sender
            io.to(session.senderId).emit("receiver-joined");

            console.log("Receiver Joined", pin);
        });

        // 3. Exchange WebRTC signaling information
        const relayToPeer = (event, data) => {

            const pin = socket.data.pin;
            const session = sessions.get(pin);

            if (!session || session.expiresAt < Date.now()) return;

            const isSender = session.senderId === socket.id;
            const isReceiver = session.receiverId === socket.id;

            if (!isSender && !isReceiver) return;

            const peerId = isSender ? session.receiverId : session.senderId;

            if (peerId) {
                io.to(peerId).emit(event, data);
            }
        };

        socket.on("offer", (data) => {
            relayToPeer("offer", data);
        })

        socket.on("answer", (data) => {
            relayToPeer("answer", data);
        });

        socket.on("ice-candidate", (data) => {
            relayToPeer("ice-candidate", data);
        });

        // 4. Disconnect handling
        socket.on("disconnect", () => {

            const pin = socket.data.pin;
            const session = sessions.get(pin);

            if (!session) return;

            if (session.senderId === socket.id) {
                clearTimeout(session.expiryTimer);

                sessions.delete(pin);

                io.to(pin).emit("peer-disconnected");

            } else if (session.receiverId === socket.id) {

                session.receiverId = null;

                io.to(session.senderId).emit("peer-disconnected");
            }

            console.log("Socket disconnected:", socket.id);
        });
    });
};
