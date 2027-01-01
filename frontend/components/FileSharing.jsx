import { useEffect, useEffectEvent, useRef, useState } from "react";
import socket from "../src/socket/socket.js";

const CHUNK_SIZE = 16 * 1024;
const SERVER_URL = (import.meta.env.VITE_SERVER_URL || "http://localhost:5000").replace(/\/+$/, "");

const Icon = ({ name, size = 20 }) => {
    const paths = {
        bolt: <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z" />,
        cloud: <path d="M17.5 19H7a5 5 0 0 1-.7-9.95A7 7 0 0 1 19.7 11.3 4 4 0 0 1 17.5 19Z" />,
        copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
        upload: <><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M5 20h14" /></>,
        download: <><path d="M12 4v12" /><path d="m7 11 5 5 5-5" /><path d="M5 20h14" /></>,
        link: <><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></>,
        file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6" /></>,
        shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />,
        check: <path d="m5 12 4 4L19 6" />,
        close: <><path d="M18 6 6 18" /><path d="m6 6 12 12" /></>,
        arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
    };
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {paths[name]}
        </svg>
    );
};

const formatBytes = (bytes) => {
    if (!bytes) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
};


function FilePicker({ id, file, dragging, onDrag, kind, onFile, disabled = false }) {
    return (
        <label htmlFor={id} className={["dropzone", file && "has-file", dragging && "dragging"].filter(Boolean).join(" ")}
            onDragOver={(event) => { event.preventDefault(); onDrag(kind); }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) onDrag(""); }}
            onDrop={(event) => {
                event.preventDefault();
                onDrag("");
                if (!disabled && event.dataTransfer.files[0]) onFile(event.dataTransfer.files[0]);
            }}>
            <input id={id} type="file" disabled={disabled} accept={kind === "cloud" ? "image/*" : undefined}
                onChange={(event) => {
                    if (event.target.files[0]) onFile(event.target.files[0]);
                    event.target.value = "";
                }} />
            <span className="drop-icon"><Icon name={file ? "check" : kind === "cloud" ? "cloud" : "upload"} size={24} /></span>
            <strong>{file ? file.name : kind === "cloud" ? "Choose an image" : "Choose a file"}</strong>
            <small>{file ? formatBytes(file.size) + " · Select to change" : kind === "cloud" ? "or drag and drop · Up to 5 MB" : "or drag and drop it here"}</small>
        </label>
    );
}

function FileSharing() {
    const [mode, setMode] = useState("direct");
    const [navigation, setNavigation] = useState("home");
    const [pin, setPin] = useState("");
    const [backupPin, setBackupPin] = useState("");
    const [backupUrl, setBackupUrl] = useState("");
    const [inputPin, setInputPin] = useState("");
    const [status, setStatus] = useState("Ready");
    const [selectedFile, setSelectedFile] = useState(null);
    const [sendProgress, setSendProgress] = useState(0);
    const [receiveProgress, setReceiveProgress] = useState(0);
    const [receivedFile, setReceivedFile] = useState(null);
    const [cloudFile, setCloudFile] = useState(null);
    const [cloudPin, setCloudPin] = useState("");
    const [downloadPin, setDownloadPin] = useState("");
    const [cloudStatus, setCloudStatus] = useState("");
    const [cloudUrl, setCloudUrl] = useState("");
    const [cloudBusy, setCloudBusy] = useState(false);
    const [durationMinutes, setDurationMinutes] = useState(10);
    const [copied, setCopied] = useState(false);
    const [connectionState, setConnectionState] = useState("new");
    const [roomActive, setRoomActive] = useState(false);
    const [roomBusy, setRoomBusy] = useState(false);
    const [sending, setSending] = useState(false);
    const [dragging, setDragging] = useState("");

    const peerRef = useRef(null);
    const channelRef = useRef(null);
    const pendingCandidatesRef = useRef([]);
    const selectedFileRef = useRef(null);
    const receiveChunksRef = useRef([]);
    const receiveMetaRef = useRef(null);
    const receiveBytesRef = useRef(0);
    const [role, setRole] = useState(null);

    useEffect(() => {
        if (!backupPin || !/failed|disconnected|interrupted|closed/i.test(status)) return;
        const controller = new AbortController();
        fetch(`${SERVER_URL}/api/images/download/${backupPin}`, { signal: controller.signal })
            .then((response) => response.ok ? response.json() : null)
            .then((data) => { if (data?.success) setBackupUrl(data.url); })
            .catch(() => {});
        return () => controller.abort();
    }, [backupPin, status]);

    const configuration = {
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
    };

    useEffect(() => () => {
        if (receivedFile?.url) URL.revokeObjectURL(receivedFile.url);
    }, [receivedFile]);

    const resetPeer = () => {
        const peer = peerRef.current;
        peerRef.current = null;
        channelRef.current = null;
        peer?.close();
        pendingCandidatesRef.current = [];
        receiveChunksRef.current = [];
        receiveMetaRef.current = null;
        receiveBytesRef.current = 0;
        setRole(null);
    };

    const processPendingCandidates = async () => {
        const peer = peerRef.current;
        if (!peer?.remoteDescription) return;
        for (const candidate of pendingCandidatesRef.current) {
            await peer.addIceCandidate(candidate);
        }
        pendingCandidatesRef.current = [];
    };

    const createPeer = () => {
        const peer = new RTCPeerConnection(configuration);
        peerRef.current = peer;
        peer.onicecandidate = (event) => {
            if (event.candidate) socket.emit("ice-candidate", event.candidate);
        };
        peer.onconnectionstatechange = () => {
            if (peerRef.current !== peer) return;
            setConnectionState(peer.connectionState);
            if (peer.connectionState === "connected") setStatus("Connected — ready to transfer");
            if (peer.connectionState === "failed") setStatus("Connection failed");
            if (peer.connectionState === "disconnected") setStatus("Peer disconnected");
        };
        return peer;
    };

    const setupDataChannel = (channel) => {
        channelRef.current = channel;
        channel.binaryType = "arraybuffer";
        channel.onopen = () => setStatus("Connected — ready to transfer");
        channel.onclose = () => { if (channelRef.current === channel) setStatus("Connection closed"); };
        channel.onerror = () => setStatus("Transfer channel error");
        channel.onmessage = (event) => {
            if (typeof event.data === "string") {
                const message = JSON.parse(event.data);
                if (message.type === "metadata") {
                    receiveMetaRef.current = message;
                    receiveChunksRef.current = [];
                    receiveBytesRef.current = 0;
                    setReceiveProgress(0);
                    setStatus(`Receiving ${message.name}`);
                }
                if (message.type === "complete") {
                    const meta = receiveMetaRef.current;
                    if (!meta) return;
                    const blob = new Blob(receiveChunksRef.current, { type: meta.mime });
                    const url = URL.createObjectURL(blob);
                    setReceivedFile({ url, name: meta.name, size: meta.size, type: meta.mime });
                    setReceiveProgress(100);
                    setStatus("File received");
                }
                return;
            }
            const chunk = event.data;
            receiveChunksRef.current.push(chunk);
            receiveBytesRef.current += chunk.byteLength;
            const meta = receiveMetaRef.current;
            if (meta) setReceiveProgress(Math.min(99, Math.round((receiveBytesRef.current / meta.size) * 100)));
        };
    };

    const createOffer = async () => {
        try {
            const peer = createPeer();
            const channel = peer.createDataChannel("file-transfer", { ordered: true });
            setupDataChannel(channel);
            const offer = await peer.createOffer();
            await peer.setLocalDescription(offer);
            socket.emit("offer", offer);
        } catch {
            setStatus("Could not create connection");
        }
    };

    const handleOffer = async (offer) => {
        try {
            const peer = createPeer();
            peer.ondatachannel = (event) => setupDataChannel(event.channel);
            await peer.setRemoteDescription(offer);
            await processPendingCandidates();
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            socket.emit("answer", answer);
        } catch {
            setStatus("Could not accept connection");
        }
    };

    const handleAnswer = async (answer) => {
        try {
            const peer = peerRef.current;
            if (!peer) return;
            await peer.setRemoteDescription(answer);
            await processPendingCandidates();
        } catch {
            setStatus("Connection answer failed");
        }
    };

    const handleIceCandidate = async (candidate) => {
        try {
            const peer = peerRef.current;
            if (!peer?.remoteDescription) {
                pendingCandidatesRef.current.push(candidate);
                return;
            }
            await peer.addIceCandidate(candidate);
        } catch {
            setStatus("Connection setup error");
        }
    };

    const offerEvent = useEffectEvent(() => createOffer());
    const receiveOfferEvent = useEffectEvent((offer) => handleOffer(offer));
    const answerEvent = useEffectEvent((answer) => handleAnswer(answer));
    const candidateEvent = useEffectEvent((candidate) => handleIceCandidate(candidate));
    const resetEvent = useEffectEvent(() => resetPeer());

    useEffect(() => {
        const onConnect = () => setStatus("Signaling server connected");
        const onDisconnect = () => {
            resetEvent();
            setRoomActive(false);
            setPin("");
            setConnectionState("new");
            setStatus("Signaling server disconnected");
        };
        const onReceiverJoined = () => {
            setStatus("Receiver joined — connecting...");
            offerEvent();
        };
        const onOffer = (offer) => receiveOfferEvent(offer);
        const onAnswer = (answer) => answerEvent(answer);
        const onIceCandidate = (candidate) => candidateEvent(candidate);
        const onPeerDisconnected = () => {
            resetEvent();
            socket.disconnect();
            setPin("");
            setRoomActive(false);
            setConnectionState("new");
            setStatus("Peer disconnected");
        };
        const onRoomExpired = () => {
            resetEvent();
            socket.disconnect();
            setPin("");
            setRoomActive(false);
            setConnectionState("new");
            setSendProgress(0);
            setReceiveProgress(0);
            setStatus("Room expired after 10 minutes");
        };
        socket.on("connect", onConnect);
        socket.on("disconnect", onDisconnect);
        socket.on("receiver-joined", onReceiverJoined);
        socket.on("offer", onOffer);
        socket.on("answer", onAnswer);
        socket.on("ice-candidate", onIceCandidate);
        socket.on("peer-disconnected", onPeerDisconnected);
        socket.on("room-expired", onRoomExpired);
        return () => {
            socket.off("connect", onConnect);
            socket.off("disconnect", onDisconnect);
            socket.off("receiver-joined", onReceiverJoined);
            socket.off("offer", onOffer);
            socket.off("answer", onAnswer);
            socket.off("ice-candidate", onIceCandidate);
            socket.off("peer-disconnected", onPeerDisconnected);
            socket.off("room-expired", onRoomExpired);
            peerRef.current?.close();
        };
    }, []);

    const createRoom = async () => {
        if (!selectedFileRef.current) {
            setStatus("Select a file before creating a room");
            return;
        }
        if (peerRef.current || roomActive || roomBusy) {
            setStatus("A connection is already active");
            return;
        }
        if (selectedFileRef.current.size > 20 * 1024 * 1024) {
            setStatus("Cloud backup supports files up to 20 MB");
            return;
        }
        setRoomBusy(true);
        setRole("sender");
        let preparedPin;
        try {
            setStatus("Preparing cloud backup…");
            const form = new FormData();
            form.append("file", selectedFileRef.current);
            const response = await fetch(`${SERVER_URL}/api/backups`, { method: "POST", body: form });
            const data = await response.json();
            if (!response.ok || !data.success) throw new Error(data.message || "Backup failed");
            preparedPin = data.pin;
            setBackupPin(preparedPin);
            setBackupUrl("");
        } catch (error) {
            setRoomBusy(false);
            setStatus(error.message || "Could not prepare cloud backup");
            return;
        }
        if (!socket.connected) socket.connect();
        socket.timeout(5000).emit("create-room", preparedPin, (error, response) => {
            setRoomBusy(false);
            if (error) return setStatus("Server timeout");
            if (!response?.success) return setStatus(response?.message || "Could not connect");
            setPin(response.pin);
            setRoomActive(true);
            setStatus("Room ready — waiting for receiver");
        });
    };

    const joinRoom = () => {
        if (!/^\d{6}$/.test(inputPin)) {
            setStatus("Enter a valid 6-digit PIN");
            return;
        }
        if (peerRef.current || roomActive || roomBusy) {
            setStatus("A connection is already active");
            return;
        }
        if (!socket.connected) socket.connect();
        setRoomBusy(true);
        setRole("receiver");
        socket.timeout(5000).emit("join-room", inputPin, (error, response) => {
            setRoomBusy(false);
            if (error) return setStatus("Server timeout");
            if (!response?.success) return setStatus(response?.message || "Could not connect");
            setBackupPin(response.backupPin || "");
            setBackupUrl("");
            setRoomActive(true);
            setStatus("Joined — waiting for sender");
        });
    };

    const sendFile = async () => {
        const file = selectedFileRef.current;
        const channel = channelRef.current;
        if (!file || channel?.readyState !== "open") {
            setStatus("Wait until the receiver is connected");
            return;
        }
        if (sending) return;
        setSending(true);
        setSendProgress(0);
        setStatus(`Sending ${file.name}`);
        try {
            channel.send(JSON.stringify({
                type: "metadata",
                name: file.name,
                size: file.size,
                mime: file.type || "application/octet-stream"
            }));
            let sent = 0;
            while (sent < file.size) {
                const slice = file.slice(sent, sent + CHUNK_SIZE);
                const buffer = await slice.arrayBuffer();
                while (channel.bufferedAmount > 256 * 1024 && channel.readyState === "open") {
                    await new Promise((resolve) => setTimeout(resolve, 10));
                }
                if (channel.readyState !== "open") throw new Error("Connection closed");
                channel.send(buffer);
                sent += buffer.byteLength;
                setSendProgress(Math.round((sent / file.size) * 100));
            }
            channel.send(JSON.stringify({ type: "complete" }));
            setStatus("File sent");
        } catch {
            setStatus("Transfer interrupted. Connect again to retry.");
        } finally {
            setSending(false);
        }
    };

    const disconnectPeer = () => {
        resetPeer();
        socket.disconnect();
        setPin("");
        setInputPin("");
        setRoomActive(false);
        setConnectionState("new");
        setStatus("Disconnected");
        setSendProgress(0);
        setReceiveProgress(0);
    };

    const copyPin = async () => {
        try {
            await navigator.clipboard.writeText(pin);
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
        } catch {
            setStatus("Could not copy the PIN. Select it to copy manually.");
        }
    };

    const openBackup = async () => {
        try {
            const response = await fetch(`${SERVER_URL}/api/images/download/${backupPin}`);
            const data = await response.json();
            if (!response.ok || !data.success) throw new Error(data.message || "Backup unavailable");
            setBackupUrl(data.url);
        } catch (error) {
            setStatus(error.message || "Backup unavailable");
        }
    };

    const uploadCloudImage = async () => {
        if (!cloudFile) {
            setCloudStatus("Choose an image first");
            return;
        }
        setCloudBusy(true);
        setCloudStatus("Uploading...");
        const formData = new FormData();
        formData.append("image", cloudFile);
        formData.append("durationMinutes", String(durationMinutes));
        try {
            const response = await fetch(`${SERVER_URL}/api/images/upload`, { method: "POST", body: formData });
            const data = await response.json();
            if (!response.ok || !data.success) throw new Error(data.message || "Upload failed");
            setCloudPin(data.pin);
            setCloudStatus("Uploaded — share this PIN");
        } catch (error) {
            setCloudStatus(error.message);
        } finally {
            setCloudBusy(false);
        }
    };

    const downloadCloudImage = async () => {
        if (!/^\d{8}$/.test(downloadPin)) {
            setCloudStatus("Enter a valid 8-digit PIN");
            return;
        }
        setCloudUrl("");
        setCloudBusy(true);
        setCloudStatus("Looking up image...");
        try {
            const response = await fetch(`${SERVER_URL}/api/images/download/${downloadPin}`);
            const data = await response.json();
            if (!response.ok || !data.success) throw new Error(data.message || "Download failed");
            setCloudUrl(data.url);
            setCloudStatus("Image is ready to view");
        } catch (error) {
            setCloudStatus(error.message);
        } finally {
            setCloudBusy(false);
        }
    };

    const chooseFile = (file) => {
        if (roomActive || roomBusy) return;
        setBackupPin("");
        setBackupUrl("");
        selectedFileRef.current = file || null;
        setSelectedFile(file || null);
        setSendProgress(0);
        setStatus(file ? "File selected — create a room" : "Ready");
    };

    const chooseCloudFile = (file) => {
        if (file && (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024)) {
            setCloudFile(null);
            setCloudPin("");
            setCloudStatus("Choose an image up to 5 MB");
            return;
        }
        setCloudFile(file || null);
        setCloudPin("");
        setCloudStatus(file ? "Ready to upload" : "");
    };

    const navigate = (destination) => {
        setNavigation(destination);
        if (destination !== "home") setMode(destination);
        document.getElementById(destination === "home" ? "overview" : "transfer-tools")
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
    };


    return (
        <main className="app-shell">
            <header className="topbar">
                <div className="brand">
                    <span className="brand-mark"><Icon name="bolt" size={23} /></span>
                    <span>DropLink<span className="brand-period">.</span></span>
                </div>
            </header>

            <div className="workspace">
                <aside className="side-nav" aria-label="Workspace navigation">
                    {[["home", "Home", "bolt"], ["direct", "Direct transfer", "link"], ["cloud", "Cloud PIN", "cloud"]].map(([key, label, icon]) => (
                        <button key={key} className={navigation === key ? "current" : ""}
                            aria-label={label} title={label} onClick={() => navigate(key)}>
                            <Icon name={icon} size={20} />
                        </button>
                    ))}
                    <span className="rail-line" />
                    <span className="rail-word">DROPLINK</span>
                </aside>
                <section className="hero" id="overview">
                    <div className="hero-content">
                        <div className="eyebrow">FILE SHARING <span /> WORKSPACE</div>
                        <h1>Share files <br />between <em>devices.</em></h1>
                        <p>Send files directly or share images with a simple PIN.</p>
                        <button className="hero-action" onClick={() => navigate("direct")}>
                            Explore transfers <Icon name="arrow" size={17} />
                        </button>
                    </div>
                </section>

                <div className="section-heading" id="transfer-tools">
                    <div><div className="section-kicker">TRANSFER TOOLS</div><h2>Choose a transfer method</h2></div>
                </div>
                <div className="mode-switch" aria-label="Transfer method">
                    <button className={mode === "direct" ? "active" : ""} aria-pressed={mode === "direct"} onClick={() => { setMode("direct"); setNavigation("direct"); }}>
                        <Icon name="link" size={19} /> Direct transfer
                    </button>
                    <button className={mode === "cloud" ? "active" : ""} aria-pressed={mode === "cloud"} onClick={() => { setMode("cloud"); setNavigation("cloud"); }}>
                        <Icon name="cloud" size={19} /> Cloud PIN
                    </button>
                </div>

                {mode === "direct" ? (
                    <section className="transfer-grid">
                        <article className="panel">
                            <div className="panel-head">
                                <span className="panel-icon"><Icon name="upload" size={23} /></span>
                                <div><h2>Send a file</h2><p>Create a room and share your PIN.</p></div>
                            </div>
                            <FilePicker id="direct-file" file={selectedFile} dragging={dragging === "direct"} onDrag={setDragging} kind="direct" onFile={chooseFile} disabled={roomActive || roomBusy} />
                            <p className="backup-note">A temporary cloud copy is prepared before sharing, up to 20 MB for 10 minutes.</p>
                            <button className="primary-btn" onClick={createRoom} disabled={!selectedFile || roomActive || roomBusy}>
                                {roomBusy ? "Preparing…" : roomActive ? "Room created" : "Back up & create room"} <Icon name="arrow" size={18} />
                            </button>
                            {pin && (
                                <div className="pin-card">
                                    <span>Room PIN</span>
                                    <div><strong>{pin}</strong><button onClick={copyPin} aria-label="Copy room PIN"><Icon name={copied ? "check" : "copy"} size={18} /></button></div>
                                    <small>{copied ? "Copied to clipboard" : "Share this PIN with the receiver"}</small>
                                </div>
                            )}
                            {connectionState === "connected" && role === "sender" && (
                                <button className="primary-btn" onClick={sendFile} disabled={!selectedFile || sending}>
                                    {sending ? "Sending…" : "Send selected file"} <Icon name="upload" size={18} />
                                </button>
                            )}
                        </article>
                        <article className="panel">
                            <div className="panel-head">
                                <span className="panel-icon alternate"><Icon name="download" size={23} /></span>
                                <div><h2>Receive a file</h2><p>Join a room using the sender's PIN.</p></div>
                            </div>
                            <label className="field-label" htmlFor="room-pin">6-digit room PIN</label>
                            <div className="pin-input">
                                <input id="room-pin" value={inputPin} onChange={(event) => setInputPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
                                    inputMode="numeric" autoComplete="one-time-code" placeholder="000000" />
                            </div>
                            <button className="secondary-btn" onClick={joinRoom} disabled={inputPin.length !== 6 || roomActive || roomBusy}>
                                {roomBusy ? "Joining…" : roomActive ? "Room joined" : "Join room"} <Icon name="arrow" size={18} />
                            </button>
                            {receivedFile ? (
                                <div className="received-card">
                                    <span className="received-icon"><Icon name="file" /></span>
                                    <div><strong>{receivedFile.name}</strong><small>{formatBytes(receivedFile.size)} · Received</small></div>
                                    <a href={receivedFile.url} download={receivedFile.name} aria-label="Download received file"><Icon name="download" /></a>
                                </div>
                            ) : <div className="empty-receive"><Icon name="file" size={20} /> Received files will appear here</div>}
                        </article>
                    </section>
                ) : (
                    <section className="transfer-grid">
                        <article className="panel">
                            <div className="panel-head">
                                <span className="panel-icon"><Icon name="cloud" size={23} /></span>
                                <div><h2>Upload an image</h2><p>Get a PIN to share your image.</p></div>
                            </div>
                            <FilePicker id="cloud-file" file={cloudFile} dragging={dragging === "cloud"} onDrag={setDragging} kind="cloud" onFile={chooseCloudFile} />
                            <label className="field-label duration-label" htmlFor="cloud-duration">Link expires after</label>
                            <select id="cloud-duration" className="duration-select" value={durationMinutes}
                                disabled={cloudBusy} onChange={(event) => setDurationMinutes(Number(event.target.value))}>
                                <option value={10}>10 minutes</option>
                                <option value={30}>30 minutes</option>
                                <option value={1440}>1 day</option>
                            </select>
                            <button className="primary-btn" onClick={uploadCloudImage} disabled={!cloudFile || cloudBusy}>
                                {cloudBusy ? "Working…" : "Upload image"} <Icon name="upload" size={18} />
                            </button>
                            {cloudPin && <div className="pin-card"><span>Image PIN</span><div><strong>{cloudPin}</strong></div><small>Share this PIN with the recipient</small></div>}
                        </article>
                        <article className="panel">
                            <div className="panel-head">
                                <span className="panel-icon alternate"><Icon name="download" size={23} /></span>
                                <div><h2>Open an image</h2><p>Retrieve an image with its PIN.</p></div>
                            </div>
                            <label className="field-label" htmlFor="cloud-pin">8-digit image PIN</label>
                            <div className="pin-input"><input id="cloud-pin" value={downloadPin}
                                onChange={(event) => { setDownloadPin(event.target.value.replace(/\D/g, "").slice(0, 8)); setCloudUrl(""); }}
                                inputMode="numeric" placeholder="00000000" /></div>
                            <button className="secondary-btn" onClick={downloadCloudImage} disabled={downloadPin.length !== 8 || cloudBusy}>
                                Open image <Icon name="arrow" size={18} />
                            </button>
                            {cloudUrl ? <a className="view-image" href={cloudUrl} target="_blank" rel="noopener noreferrer">View image in a new tab <Icon name="arrow" size={16} /></a> : <div className="empty-receive"><Icon name="cloud" size={20} /> Images are stored in the cloud</div>}
                        </article>
                    </section>
                )}

                {mode === "direct" && backupPin && (
                    <section className="backup-card" aria-live="polite">
                        <div><strong>Cloud backup available</strong><p>Use this copy if the direct transfer stops. PIN {backupPin}</p></div>
                        {backupUrl ? <a className="view-image" href={backupUrl} target="_blank" rel="noopener noreferrer">Open backup <Icon name="arrow" size={16} /></a>
                            : <button className="hero-action" onClick={openBackup}>Get backup <Icon name="arrow" size={16} /></button>}
                    </section>
                )}
                <section className="transfer-status" aria-live="polite">
                    <div className="status-left"><span className="status-dot" /><span>{mode === "direct" ? status : cloudStatus || "Cloud storage ready"}</span></div>
                    {mode === "direct" && (sendProgress > 0 || receiveProgress > 0) && (
                        <div className="progress-wrap">
                            <div className="progress-label"><span>{sendProgress > 0 ? "Sending" : "Receiving"}</span><strong>{sendProgress > 0 ? sendProgress : receiveProgress}%</strong></div>
                            <div className="progress-track"><span style={{ width: (sendProgress > 0 ? sendProgress : receiveProgress) + "%" }} /></div>
                        </div>
                    )}
                    {mode === "direct" && (roomActive || pin) && <button className="disconnect" onClick={disconnectPeer}><Icon name="close" size={15} /> Disconnect</button>}
                </section>
                <footer><span>DropLink</span><span>Direct transfers · Cloud images</span></footer>
            </div>
        </main>
    );
}

export default FileSharing;

