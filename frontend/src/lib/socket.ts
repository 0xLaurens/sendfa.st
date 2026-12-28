import {hasId, isRecord} from "../types/message.ts";
import {atom, computed, type WritableAtom} from "nanostores";
import type {User} from "../types/user.ts";
import type {Room} from "../types/room.ts";
import {interruptTransfers} from "./file.ts";
import {
    closeAllWebRtcConnections,
    closeWebRtcConnection,
    createRtcOffer,
    handleIceCandidate,
    handleRtcAnswer,
    handleRtcOffer
} from "./webrtc.ts";

export const isConnected = atom(false);
export const users: WritableAtom<User[]> = atom([]);
export const identity: WritableAtom<User | undefined> = atom(undefined);
export const room: WritableAtom<Room | undefined> = atom(undefined);
export const roomId: WritableAtom<string | undefined> = atom(undefined);
export const roomExists: WritableAtom<boolean> = atom(false);
export const roomAdmitted = atom(false);
export const invitation = atom<{code:string; expires:number} | undefined>();
export const pending = atom<{id:string; match:string; device:string; expires:number} | undefined>();
export const connectionError = atom<string | undefined>(undefined);
export const connectionNotice = atom<string | undefined>(undefined);
export const downloadCancelled: WritableAtom<boolean> = atom(false);
export const checkedRoomCode: WritableAtom<boolean> = atom(false);

export const admittedRoomPath = computed([roomAdmitted, roomId], (admitted, id) => {
    if (admitted && id) return `/r/${id}`;
    return undefined;
});

class WebsocketManager {
    private socket: WebSocket | null = null;
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    private reconnectAttempts = 0;
    private readonly url: string;
    private readonly createRoom: boolean;
    private admissionFailed = false;
    private lifecycle = 0;
    private connecting = false;

    constructor(url: string, createRoom = false) {
        this.url = url;
        this.createRoom = createRoom;
    }

    async connect() {
        if (this.admissionFailed) return;
        if (this.socket?.readyState === WebSocket.CONNECTING || this.socket?.readyState === WebSocket.OPEN) return;
        if (this.connecting) return;
        this.connecting = true;
        connectionError.set(undefined);
        const lifecycle = this.lifecycle;

        try {
            if (this.reconnectTimer) {
                clearTimeout(this.reconnectTimer);
                this.reconnectTimer = null;
            }

            const existingId = roomId.get();
            if (this.createRoom && existingId === undefined) {
                try {
                    const response = await fetch(this.url.replace(/^ws/, "http").replace(/\/api\/websocket.*$/, "/api/rooms"), {method: "POST"});
                    if (lifecycle !== this.lifecycle) return;
                    if (!response.ok) throw new Error("Unable to create a room");
                    const created: unknown = await response.json();
                    if (lifecycle !== this.lifecycle) return;
                    if (!hasId(created)) throw new Error("Invalid room response");
                    roomId.set(created.id);
                } catch {
                    if (lifecycle !== this.lifecycle) return;
                    isConnected.set(false);
                    connectionError.set("Unable to create a sharing room. Please try again.");
                    return;
                }
            } else if (existingId) {
                const apiBase = this.url.replace(/^ws/, "http").replace(/\/api\/websocket.*$/, "/api/rooms/");
                try {
                    const status = await fetch(`${apiBase}${existingId}`, {cache: "no-store"});
                    if (lifecycle !== this.lifecycle) return;
                    let failure: unknown = null;
                    if (status.status === 404 || status.status === 400) failure = await status.json();
                    if (lifecycle !== this.lifecycle) return;
                    if (isRecord(failure) && ((status.status === 404 && failure.exists === false) ||
                        (status.status === 400 && failure.error === "invalid_room_id"))) {
                        this.admissionFailed = true;
                        roomExists.set(false);
                        checkedRoomCode.set(true);
                        connectionError.set("This room link is invalid or has expired.");
                        return;
                    }
                } catch {
                    if (lifecycle !== this.lifecycle) return;
                    // Preserve retry behavior for temporary network failures.
                }
            }
            if (lifecycle !== this.lifecycle) return;
            const target = new URL(this.url);
            const id = roomId.get();
            if (id) target.searchParams.set("roomId", id);
            const socket = new WebSocket(target.toString());
            this.socket = socket;
            socket.onopen = () => {
                if (this.socket !== socket) return;
                isConnected.set(true);
            }

            socket.onclose = () => {
                if (this.socket !== socket) return;
                this.socket = null;
                if (target.pathname === "/api/pair") {
                    const expires = pending.get()?.expires ?? invitation.get()?.expires;
                    const connected = roomAdmitted.get();
                    this.close();
                    if (connected) connectionError.set("Device disconnected.");
                    else if (expires && expires <= Date.now() + 1000) connectionError.set("Code expired");
                    else if (expires) connectionError.set("Connection request ended.");
                    else connectionError.set("Could not connect. Check the code or wait a minute before trying again.");
                    return;
                }
                if (roomAdmitted.get()) {
                    interruptTransfers();
                    connectionNotice.set("Connection lost. Interrupted transfers must be restarted after reconnecting.");
                }
                isConnected.set(false);
                roomAdmitted.set(false);
                users.set([]);
                closeAllWebRtcConnections()
                if (!this.admissionFailed && roomId.get() !== undefined) {
                    const ceiling = Math.min(30_000, 1_000 * 2 ** this.reconnectAttempts++);
                    const delay = Math.floor(ceiling * (0.5 + Math.random() * 0.5));
                    this.reconnectTimer = setTimeout(() => {
                        this.reconnectTimer = null;
                        void this.connect();
                    }, delay);
                }
            }

            socket.onerror = () => {};

            socket.onmessage = async (event) => {
                if (this.socket !== socket || typeof event.data !== "string") return;
                try {
                    await this.handleMessages(JSON.parse(event.data));
                } catch {
                    // Ignore malformed server frames without logging signaling data.
                }
            }
        } finally {
            if (lifecycle === this.lifecycle) this.connecting = false;
        }
    }

    getWebSocket(): WebSocket | null {
        return this.socket;
    }

    close() {
        this.lifecycle++;
        this.connecting = false;
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
        const socket = this.socket;
        this.socket = null;
        socket?.close();
        closeAllWebRtcConnections();
        interruptTransfers();
        roomId.set(undefined);
        invitation.set(undefined);
        pending.set(undefined);
        roomAdmitted.set(false);
        isConnected.set(false);
        users.set([]);
        connectionError.set(undefined);
        connectionNotice.set(undefined);
        this.admissionFailed = false;
        this.reconnectAttempts = 0;
    }

    async handleMessages(data: unknown) {
        if (!isRecord(data)) return;
        switch (data.type) {
            case "INVITE":
                if (typeof data.code === "string" && typeof data.remaining === "number")
                    invitation.set({code:data.code, expires:Date.now()+data.remaining});
                break;
            case "PENDING":
                if (typeof data.id === "string" && typeof data.match === "string" && typeof data.device === "string" && typeof data.remaining === "number")
                    pending.set({id:data.id, match:data.match, device:data.device, expires:Date.now()+data.remaining});
                break;
            case "IDENTITY": {
                if (hasId(data.user)) identity.set(data.user);
                break;
            }
            case "ROOM_JOINED": {
                const roster: unknown = data.users ?? [];
                if (!hasId(data.room) || !Array.isArray(roster) || !roster.every(hasId)) return;
                if ("user_count" in data.room && typeof data.room.user_count !== "number") return;
                downloadCancelled.set(false);
                pending.set(undefined);
                invitation.set(undefined);
                checkedRoomCode.set(true);
                room.set(data.room);
                roomExists.set(true);
                roomAdmitted.set(true);
                this.reconnectAttempts = 0;
                users.set(roster.filter((user) => user.id !== identity.get()?.id));
                break;
            }
            case "USER_JOINED": {
                const peer = data.user;
                if (!hasId(peer)) return;
                // use a set to make sure we don't have duplicates
                if (!users.get().find(user => user.id === peer.id)) {
                    users.set([...users.get(), peer]);
                    await createRtcOffer(this.socket, peer.id);
                }

                break;
            }
            case "USER_LEFT": {
                const peer = data.user;
                if (!hasId(peer)) return;
                users.set(users.get().filter(user => user.id !== peer.id));
                closeWebRtcConnection(peer.id);
                break;
            }
            case "OFFER": {
                const payload = data.payload;
                if (!isRecord(payload) || typeof payload.from !== "string" || !isRecord(payload.offer) ||
                    payload.offer.type !== "offer" || typeof payload.offer.sdp !== "string") return;
                await handleRtcOffer(this.socket, payload.from, {type: "offer", sdp: payload.offer.sdp});
                break;
            }
            case "ANSWER": {
                const payload = data.payload;
                if (!isRecord(payload) || typeof payload.from !== "string" || !isRecord(payload.answer) ||
                    payload.answer.type !== "answer" || typeof payload.answer.sdp !== "string") return;
                await handleRtcAnswer(payload.from, {type: "answer", sdp: payload.answer.sdp});
                break;
            }
            case "ICE_CANDIDATE": {
                const payload = data.payload;
                if (!isRecord(payload) || typeof payload.from !== "string" || !isRecord(payload.candidate)) return;
                const candidate = payload.candidate;
                if (typeof candidate.candidate !== "string" ||
                    (candidate.sdpMid != null && typeof candidate.sdpMid !== "string") ||
                    (candidate.sdpMLineIndex != null && typeof candidate.sdpMLineIndex !== "number") ||
                    (candidate.usernameFragment != null && typeof candidate.usernameFragment !== "string")) return;
                await handleIceCandidate(payload.from, {candidate: candidate.candidate, sdpMid: candidate.sdpMid ?? null,
                    sdpMLineIndex: candidate.sdpMLineIndex ?? null, usernameFragment: candidate.usernameFragment ?? null});
                break;
            }
            case "CANCEL_DOWNLOAD": {
                downloadCancelled.set(true);
                break;
            }
            case "ROOM_REJECTED": {
                this.admissionFailed = true;
                roomExists.set(false);
                checkedRoomCode.set(true);
                connectionError.set("The room rejected this connection. Please request a new link.");
                this.socket?.close();
                break;
            }
        }
    }
}

export function sendCancelDownload(socket: WebSocket | null) {
    send(socket, {
        type: "CANCEL_DOWNLOAD",
        payload: {
            roomId: roomId.get()
        }
    });
}

export function sendWebRtcMessage(socket: WebSocket | null, type: string, payload: unknown) {
    send(socket, {type, payload});
}

function send(socket: WebSocket | null, message: unknown) {
    if (socket?.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(message));
}

export default WebsocketManager;
