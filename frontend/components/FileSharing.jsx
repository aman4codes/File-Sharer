
import { useEffect, useRef, useState } from "react";
import socket from "../src/socket/socket.js";

function FileSharing() {

    const [pin, setPin] = useState("");
    const [inputPin, setInputPin] = useState("");
    const [status, setStatus] = useState("Disconnected");

    // Store peer connection without triggering React renders
    const peerRef = useRef(null);

    const configuration = {
        iceServers: [
            {
                urls: "stun:stun.l.google.com:19302"
            }
        ]
    };


    // Create WebRTC connection
    const createPeer = () => {

        const peer = new RTCPeerConnection(configuration);

        peerRef.current = peer;

        // Exchange ICE candidates
        peer.onicecandidate = (event) => {

            if (event.candidate) {

                socket.emit(
                    "ice-candidate",
                    event.candidate
                );

            }

        };

        // Monitor connection
        peer.onconnectionstatechange = () => {

            console.log(
                "Connection state:",
                peer.connectionState
            );

            setStatus(peer.connectionState);

        };

        return peer;
    };


    // Sender creates offer
    const createOffer = async () => {

        const peer = createPeer();

        const offer = await peer.createOffer();

        await peer.setLocalDescription(offer);

        socket.emit("offer", offer);

    };


    // Receiver handles offer
    const handleOffer = async (offer) => {

        const peer = createPeer();

        await peer.setRemoteDescription(
            new RTCSessionDescription(offer)
        );

        const answer = await peer.createAnswer();

        await peer.setLocalDescription(answer);

        socket.emit("answer", answer);

    };


    // Sender handles answer
    const handleAnswer = async (answer) => {

        const peer = peerRef.current;

        if (!peer) return;

        await peer.setRemoteDescription(
            new RTCSessionDescription(answer)
        );

    };


    // Handle incoming ICE candidates
    const handleIceCandidate = async (candidate) => {

        const peer = peerRef.current;

        if (!peer) return;

        try {

            await peer.addIceCandidate(
                new RTCIceCandidate(candidate)
            );

        } catch (error) {

            console.error("ICE error:", error);

        }

    };


    // Socket event listeners
    useEffect(() => {

        const onConnect = () => {
            setStatus("Connected to signaling server");
        };

        const onDisconnect = () => {
            setStatus("Signaling disconnected");
        };

        const onReceiverJoined = async () => {

            setStatus("Receiver joined. Creating offer...");

            try {
                await createOffer();
            } catch (error) {
                console.error(error);
                setStatus("Offer creation failed");
            }

        };

        const onOffer = async (offer) => {

            try {
                await handleOffer(offer);
            } catch (error) {
                console.error(error);
                setStatus("Offer handling failed");
            }

        };

        const onAnswer = async (answer) => {

            try {
                await handleAnswer(answer);
            } catch (error) {
                console.error(error);
                setStatus("Answer handling failed");
            }

        };

        const onIceCandidate = async (candidate) => {
            await handleIceCandidate(candidate);
        };

        const onPeerDisconnected = () => {
            setStatus("Peer disconnected");
        };

        socket.on("connect", onConnect);
        socket.on("disconnect", onDisconnect);
        socket.on("receiver-joined", onReceiverJoined);
        socket.on("offer", onOffer);
        socket.on("answer", onAnswer);
        socket.on("ice-candidate", onIceCandidate);
        socket.on("peer-disconnected", onPeerDisconnected);

        return () => {

            socket.off("connect", onConnect);
            socket.off("disconnect", onDisconnect);
            socket.off("receiver-joined", onReceiverJoined);
            socket.off("offer", onOffer);
            socket.off("answer", onAnswer);
            socket.off("ice-candidate", onIceCandidate);
            socket.off("peer-disconnected", onPeerDisconnected);

            peerRef.current?.close();
            peerRef.current = null;

        };

    }, []);


    // Create room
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


    // Join room
    const joinRoom = () => {

        if (!/^\d{6}$/.test(inputPin)) {
            setStatus("Enter valid PIN");
            return;
        }

        if (!socket.connected) {
            socket.connect();
        }

        socket.timeout(5000).emit(
            "join-room",
            inputPin,
            (err, response) => {

                if (err) {
                    setStatus("Server timeout");
                    return;
                }

                if (response.success) {
                    setStatus("Joined room. Negotiating...");
                } else {
                    setStatus(response.message);
                }

            }
        );

    };


    return (

        <div>

            <h2>P2P File Sharing</h2>

            <h3>Status: {status}</h3>

            <hr />

            <h3>Sender</h3>

            <button onClick={createRoom}>
                Create PIN
            </button>

            {pin && <h2>PIN: {pin}</h2>}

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
