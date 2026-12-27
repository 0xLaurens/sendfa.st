import {atom} from "nanostores";
import type {Connection} from "../types/connection.ts";
import {identity, room, sendWebRtcMessage} from "./socket.ts";
import {addIncomingFileOffer, buildFile, createFilesOffer, filesUploaded, sendFile} from "./file.ts";
import {isRecord} from "../types/message.ts";
import {FileOfferType, isFileOffer} from "../types/file.ts";
import type {ToastData} from "../types/toast.ts";
import {addToast} from "./toast.ts";

export const connections = atom(new Map<string, Connection>());

export function selectFiles(files: File[]) {
    filesUploaded.set(files);
    for (const connection of connections.get().values()) {
        if (!connection.waitingForFiles || connection.dataChannel?.readyState !== "open") continue;
        connection.waitingForFiles = false;
        createFilesOffer(files, connection.target);
    }
}

async function applyPendingIceCandidates(connection: Connection) {
    const candidates = connection.pendingIceCandidates.splice(0);
    for (const candidate of candidates) {
        await connection.peerConnection.addIceCandidate(candidate);
    }
}

function _setupDataChannelListeners(connection: Connection) {
    if (!connection.dataChannel) return;
    connection.dataChannel.onopen = () => {
        console.log("Data channel opened");
        const isReceiver = filesUploaded.get() === null;
        if (!isReceiver) return;
        const payload = {
            userId: identity.get()?.id,
            type: FileOfferType.ReadyForOffer
        }
        connection.dataChannel?.send(JSON.stringify(payload));
    }

    connection.dataChannel.onclose = () => {
        console.log("Data channel closed");
    }

    connection.dataChannel.onmessage = (event) => {
        if (typeof event.data === "string") {
            let data: unknown;
            try { data = JSON.parse(event.data); } catch { return; }
            if (!isRecord(data)) return;
            if (data.type === FileOfferType.ReadyForOffer) {
                if (data.userId !== connection.target) return;
                const files = filesUploaded.get();
                if (files) createFilesOffer(files, connection.target);
                else connection.waitingForFiles = true;
                return;
            }
            if (!isFileOffer(data)) return;
            switch (data.type) {
                case FileOfferType.Offer:
                    addIncomingFileOffer(data);
                    break;
                case FileOfferType.AcceptOffer: {
                    const toast: ToastData = {
                        id: Date.now(),
                        type: "success",
                        title: "File Transfer",
                        description: "A user has started downloading"
                    }
                    addToast(toast);
                    void sendFile(data).catch(console.error);
                    break;
                }
                case FileOfferType.RequestNextFile:
                    console.log("Requesting next file");
                    void sendFile(data).catch(console.error);
                    break;
            }
        }

        if (event.data instanceof ArrayBuffer) {
            void buildFile(event.data).catch(console.error);
        }
    }
}

function _setupPeerConnectionListeners(connection: Connection, socket: WebSocket | null) {
    connection.peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
            const payload = {
                roomId: room.get()?.id,
                candidate: event.candidate,
                from: identity.get()?.id,
                to: connection.target,
            }

            sendWebRtcMessage(socket, "ICE_CANDIDATE", payload);
        }
    }

    connection.peerConnection.oniceconnectionstatechange = () => {
        console.log("ICE Connection State Change", connection.peerConnection.iceConnectionState);
    }

    connection.peerConnection.ondatachannel = (event) => {
        connection.dataChannel = event.channel;
        connection.dataChannel.binaryType = "arraybuffer";

        _setupDataChannelListeners(connection);
    }

}

export async function createRtcOffer(socket: WebSocket | null, target: string) {
    if (connections.get().has(target)) return;
    const connection: Connection = {
        peerConnection: new RTCPeerConnection({iceServers: [{urls: "stun:stun.l.google.com:19302"}]}),
        pendingIceCandidates: [],
        target
    };
    connections.get().set(target, connection);
    connection.dataChannel = connection.peerConnection.createDataChannel("files");
    connection.dataChannel.binaryType = "arraybuffer";

    _setupPeerConnectionListeners(connection, socket);
    _setupDataChannelListeners(connection);


    const offer = await connection.peerConnection.createOffer();
    await connection.peerConnection.setLocalDescription(offer);


    const payload = {
        roomId: room.get()?.id,
        offer: offer,
        from: identity.get()?.id,
        to: target,
    }

    sendWebRtcMessage(socket, "OFFER", payload);
}

export async function handleRtcOffer(socket: WebSocket | null, from: string, offer: RTCSessionDescriptionInit) {
    const connection: Connection = {
        peerConnection: new RTCPeerConnection({iceServers: [{urls: "stun:stun.l.google.com:19302"}]}),
        pendingIceCandidates: [],
        target: from
    };
    connections.get().set(from, connection);

    _setupPeerConnectionListeners(connection, socket);

    await connection.peerConnection.setRemoteDescription(offer);
    await applyPendingIceCandidates(connection);
    const answer = await connection.peerConnection.createAnswer();
    await connection.peerConnection.setLocalDescription(answer);

    const payload = {
        roomId: room.get()?.id,
        answer: answer,
        from: identity.get()?.id,
        to: from,
    }

    sendWebRtcMessage(socket, "ANSWER", payload);
}

export async function handleRtcAnswer(from: string, answer: RTCSessionDescriptionInit) {
    const connection = connections.get().get(from);
    if (!connection) {
        console.error("Handle Answer", "Connection not found");
        return;
    }

    await connection.peerConnection.setRemoteDescription(answer);
    await applyPendingIceCandidates(connection);
}

export async function handleIceCandidate(from: string, candidate: RTCIceCandidateInit) {
    const connection = connections.get().get(from);
    if (!connection) {
        console.error("Handle ICE Candidate", "Connection not found");
        return;
    }

    if (!connection.peerConnection.remoteDescription) {
        connection.pendingIceCandidates.push(candidate);
        return;
    }

    await connection.peerConnection.addIceCandidate(candidate);
}

export function closeWebRtcConnection(target: string) {
    const connection = connections.get().get(target);
    if (!connection) return;

    connection.peerConnection.close();
    connection.dataChannel?.close();
    connections.get().delete(target);
}

export function closeAllWebRtcConnections() {
    connections.get().forEach((connection, target) => {
        connection.peerConnection.close();
        connection.dataChannel?.close();
        connections.get().delete(target);
    });
}
