
import { useEffect, useState } from "react";
import socket from "../src/socket/socket.js";

function FileSharing() {

    const [pin, setPin] = useState("");
    const [inputPin, setInputPin] = useState("");
    const [status, setStatus] = useState("Disconnected");

    useEffect(() => {

        const handleConnect = () => {
            setStatus("Connected to signaling server");
        };

        const handleDisconnect = () => {
            setStatus("Disconnected");
        };

        const handleReceiverJoined = () => {
            setStatus("Receiver joined! Ready for WebRTC.");
        };

        const handlePeerDisconnected = () => {
            setStatus("Peer disconnected");
        };

        socket.on("connect", handleConnect);
        socket.on("disconnect", handleDisconnect);
        socket.on("receiver-joined", handleReceiverJoined);
        socket.on("peer-disconnected", handlePeerDisconnected);

        return () => {
            socket.off("connect", handleConnect);
            socket.off("disconnect", handleDisconnect);
            socket.off("receiver-joined", handleReceiverJoined);
            socket.off("peer-disconnected", handlePeerDisconnected);
        };

    }, []);


    // Sender creates a room
    const createRoom = () => {

        if (!socket.connected) {
            socket.connect();
        }

        socket.timeout(5000).emit(
            "create-room",
            (err, response) => {

                if (err) {
                    setStatus("Server timeout");
                    return;
                }

                if (response.success) {
                    setPin(response.pin);
                    setStatus("Waiting for receiver...");
                } else {
                    setStatus(response.message);
                }
            }
        );
    };


    // Receiver joins using PIN
    const joinRoom = () => {

        if (!inputPin.trim()) return;

        if (!socket.connected) {
            socket.connect();
        }

        socket.timeout(5000).emit(
            "join-room",
            inputPin.trim(),
            (err, response) => {

                if (err) {
                    setStatus("Server timeout");
                    return;
                }

                if (response.success) {
                    setStatus("Joined room successfully!");
                } else {
                    setStatus(response.message);
                }
            }
        );
    };


    return (
        <div>

            <h2>Peer-to-Peer File Sharing</h2>

            <p>Status: {status}</p>

            <hr />

            <h3>Sender</h3>

            <button onClick={createRoom}>
                Create Sharing PIN
            </button>

            {pin && <h2>Your PIN: {pin}</h2>}

            <hr />

            <h3>Receiver</h3>

            <input
                value={inputPin}
                onChange={(e) => setInputPin(e.target.value)}
                placeholder="Enter PIN"
                maxLength={6}
            />

            <button onClick={joinRoom}>
                Join Room
            </button>

        </div>
    );
}

export default FileSharing;
