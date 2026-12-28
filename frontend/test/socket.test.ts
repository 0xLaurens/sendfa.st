import { FileOfferType, isFileOffer } from "../src/types/file.ts";
import { connectTabs } from "../src/lib/tab-transfer.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/webrtc.ts", () => ({
  closeAllWebRtcConnections: vi.fn(),
  closeWebRtcConnection: vi.fn(),
  createRtcOffer: vi.fn(),
  handleIceCandidate: vi.fn(),
  handleRtcAnswer: vi.fn(),
  handleRtcOffer: vi.fn(),
}));
vi.mock("../src/lib/file.ts", async () => {
  const { atom } = await import("nanostores");
  return { interruptTransfers: vi.fn(), filesUploaded: atom(null), createFilesOffer: vi.fn() };
});

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  readyState = FakeWebSocket.CONNECTING;
  url: string;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: { data: string }) => Promise<void>) | null = null;
  close = vi.fn(() => { this.readyState = 3; });
  send = vi.fn();
  constructor(url: string) { this.url = url; FakeWebSocket.instances.push(this); }
  static at(index: number) {
    const socket = this.instances.at(index);
    if (!socket) throw new Error("Expected a socket instance");
    return socket;
  }
  static instances: FakeWebSocket[] = [];
}

const createdId = "123e4567-e89b-42d3-a456-426614174000";
let socketApi: typeof import("../src/lib/socket.ts");
let fetchMock: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<unknown>>>;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.resetModules();
  FakeWebSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeWebSocket);
  fetchMock = vi.fn((url: string) => Promise.resolve({
    ok: true,
    json: () => Promise.resolve({ id: createdId }),
    url,
  }));
  vi.stubGlobal("fetch", fetchMock);
  socketApi = await import("../src/lib/socket.ts");
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("transfers files between approved tabs without WebRTC and isolates other rooms", async () => {
  const file = new File(["hello"], "hello.txt");
  // Node 22 clones File as Blob. Preserve the filename across the real channel as browsers do.
  if (!(structuredClone(file) instanceof File)) {
    vi.stubGlobal("BroadcastChannel", class extends BroadcastChannel {
      constructor(name: string) {
        super(name);
        this.addEventListener("message", ({data}) => {
          if (!Array.isArray(data)) return;
          data.forEach(({blob, name}, index) => {
            if (blob instanceof Blob && typeof name === "string") data[index] = new File([blob], name);
          });
        });
      }
      override postMessage(message: unknown) {
        if (Array.isArray(message) && message.every(item => item instanceof File)) {
          message = message.map(blob => ({blob, name: blob.name}));
        }
        super.postMessage(message);
      }
    });
  }
  const room = crypto.randomUUID();
  const unrelated = vi.fn();
  const received = Promise.withResolvers<File[]>();
  const started = Promise.withResolvers<boolean>();
  const ready = Promise.withResolvers<BroadcastChannel>();
  const closeOther = connectTabs(crypto.randomUUID(), unrelated, unrelated);
  const closeSender = connectTabs(room, ready.resolve, vi.fn(), () => { started.resolve(true); });
  const closeReceiver = connectTabs(room, vi.fn(), (files, channel) => {
    received.resolve(files);
    channel.postMessage("download-started");
  });
  try {
    (await ready.promise).postMessage([file]);
    const [copy] = await received.promise;
    expect(copy?.name).toBe("hello.txt");
    expect(await copy?.text()).toBe("hello");
    await started.promise;
    expect(unrelated).not.toHaveBeenCalled();
  } finally {
    closeSender();
    closeReceiver();
    closeOther();
  }
});

it("announces readiness once even when the incoming channel is already open", async () => {
  const rtc = await vi.importActual<typeof import("../src/lib/webrtc.ts")>("../src/lib/webrtc.ts");
  socketApi.identity.set({id:"receiver"});
  const channel = {readyState:"open", send:vi.fn(), onopen:null as null | (() => void)};
  vi.stubGlobal("RTCPeerConnection", class {
    ondatachannel?: (event: {channel: typeof channel}) => void;
    setRemoteDescription() { this.ondatachannel?.({channel}); }
    createAnswer() { return {type:"answer"}; }
    setLocalDescription() {}
  });
  await rtc.handleRtcOffer(null, "sender", {type:"offer"});
  expect(channel.send).toHaveBeenCalledWith(JSON.stringify({userId:"receiver", type:FileOfferType.ReadyForOffer}));
  channel.onopen?.();
  expect(channel.send).toHaveBeenCalledTimes(1);
});

it("offers files once to a recipient who joined before selection", async () => {
  const rtc = await vi.importActual<typeof import("../src/lib/webrtc.ts")>("../src/lib/webrtc.ts");
  const { createFilesOffer, filesUploaded } = await import("../src/lib/file.ts");
  filesUploaded.set(null);
  const channel = { readyState: "open", send: vi.fn(), onmessage: null as null | ((event: {data: string}) => void) };
  vi.stubGlobal("RTCPeerConnection", class {
    createDataChannel() { return channel; }
    createOffer() { return { type: "offer" }; }
    setLocalDescription() {}
  });
  await rtc.createRtcOffer(null, "recipient");
  expect(channel.send).not.toHaveBeenCalled();
  channel.onmessage?.({ data: JSON.stringify({ type: FileOfferType.ReadyForOffer, userId: "recipient" }) });
  expect(channel.send).toHaveBeenCalledTimes(1);
  expect(createFilesOffer).not.toHaveBeenCalled();
  const files = [new File(["hello"], "hello.txt")];
  rtc.selectFiles(files);
  expect(createFilesOffer).toHaveBeenCalledWith(files, "recipient");
  rtc.selectFiles([new File(["other"], "other.txt")]);
  expect(createFilesOffer).toHaveBeenCalledTimes(1);
});

describe("WebsocketManager public connection boundary", () => {
  it("ignores malformed room rosters before granting admission", async () => {
    const manager = new socketApi.default("ws://localhost:8787/api/websocket");
    await manager.connect();
    await FakeWebSocket.at(0).onmessage?.({ data: JSON.stringify({
      type: "ROOM_JOINED", room: { id: createdId }, users: [null],
    }) });
    expect(socketApi.roomAdmitted.get()).toBe(false);
    manager.close();
  });

  it("requires a file offer to reference a file in its manifest", () => {
    const offer = { type: FileOfferType.Offer, id: "offer", from: "peer", to: "receiver",
      currentFile: 0, files: [{ name: "file", size: 2, mime: "" }] };
    expect(isFileOffer(offer)).toBe(true);
    expect(isFileOffer({ ...offer, currentFile: 1 })).toBe(false);
  });

  it("does not mistake a transient room status failure for an expired room", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503 });
    socketApi.roomId.set(createdId);
    const manager = new socketApi.default("ws://localhost:8787/api/websocket");
    await manager.connect();
    expect(socketApi.connectionError.get()).toBeUndefined();
    expect(FakeWebSocket.instances).toHaveLength(1);
    manager.close();
  });

  it("stops and explains an explicit terminal rejection", async () => {
    vi.useFakeTimers();
    socketApi.roomId.set(createdId);
    const manager = new socketApi.default("ws://localhost:8787/api/websocket");
    await manager.connect();
    const socket = FakeWebSocket.at(0);
    await socket.onmessage?.({ data: JSON.stringify({ type: "ROOM_REJECTED" }) });
    socket.onclose?.();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(socketApi.connectionError.get()).toMatch(/reject/i);
    manager.close();
    vi.useRealTimers();
  });

  it("interrupts transfers and replaces the roster when the same room reconnects", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
    socketApi.roomId.set(createdId);
    const manager = new socketApi.default("ws://localhost:8787/api/websocket");
    await manager.connect();
    const first = FakeWebSocket.at(0);
    await first.onmessage?.({ data: JSON.stringify({ type: "ROOM_JOINED", room: { id: createdId }, users: [{ id: "old" }] }) });
    first.onclose?.();
    expect(socketApi.users.get()).toEqual([]);
    expect(socketApi.connectionNotice.get()).toMatch(/restart/i);
    await vi.advanceTimersByTimeAsync(500);
    const second = FakeWebSocket.at(1);
    expect(new URL(second.url).searchParams.get("roomId")).toBe(createdId);
    await second.onmessage?.({ data: JSON.stringify({ type: "ROOM_JOINED", room: { id: createdId }, users: [{ id: "new" }] }) });
    first.onclose?.();
    first.onopen?.();
    await first.onmessage?.({ data: JSON.stringify({ type: "USER_JOINED", user: { id: "stale" } }) });
    expect(socketApi.users.get()).toEqual([{ id: "new" }]);
    expect(socketApi.roomAdmitted.get()).toBe(true);
    const { interruptTransfers } = await import("../src/lib/file.ts");
    expect(interruptTransfers).toHaveBeenCalledOnce();
    manager.close();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("retries opaque failures with capped exponential jitter and cancels on close", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    socketApi.roomId.set(createdId);
    const manager = new socketApi.default("ws://localhost:8787/api/websocket");
    await manager.connect();
    for (const delay of [999, 1999, 3998, 7996, 15992, 29985, 29985]) {
      const socket = FakeWebSocket.at(-1);
      socket.onerror?.();
      socket.onclose?.();
      const count = FakeWebSocket.instances.length;
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(FakeWebSocket.instances).toHaveLength(count);
      await vi.advanceTimersByTimeAsync(1);
      expect(FakeWebSocket.instances).toHaveLength(count + 1);
    }
    FakeWebSocket.at(-1).onclose?.();
    manager.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeWebSocket.instances).toHaveLength(8);
  });

  it("checks a newly created room after an opaque upgrade failure and stops if it expired", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
    const manager = new socketApi.default("ws://localhost:8787/api/websocket", true);
    await manager.connect();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: () => Promise.resolve({ exists: false }) });
    FakeWebSocket.at(0).onclose?.();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(socketApi.connectionError.get()).toMatch(/expired/i);
    manager.close();
  });

  it("does not treat an unrelated 404 response as authoritative expiry", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: () => Promise.resolve({ error: "not_found" }) });
    socketApi.roomId.set(createdId);
    const manager = new socketApi.default("ws://localhost:8787/api/websocket");
    await manager.connect();
    expect(socketApi.connectionError.get()).toBeUndefined();
    expect(FakeWebSocket.instances).toHaveLength(1);
    manager.close();
  });

  it("continues after a network error checking room status", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("network"));
    socketApi.roomId.set(createdId);
    const manager = new socketApi.default("ws://localhost:8787/api/websocket");
    await manager.connect();
    expect(socketApi.connectionError.get()).toBeUndefined();
    expect(FakeWebSocket.instances).toHaveLength(1);
    manager.close();
  });

  it("does not reconnect when closed during a status check", async () => {
    let resolveStatus!: (value: unknown) => void;
    fetchMock.mockImplementationOnce(() => new Promise(resolve => { resolveStatus = resolve; }));
    socketApi.roomId.set(createdId);
    const manager = new socketApi.default("ws://localhost:8787/api/websocket");
    const connecting = manager.connect();
    manager.close();
    resolveStatus({ ok: true, status: 200 });
    await connecting;
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it("creates before websocket connection and gates admission on ROOM_JOINED, not open", async () => {
    const manager = new socketApi.default("ws://localhost:8787/api/websocket", true);
    const admissionStates: boolean[] = [];
    const unlisten = socketApi.roomAdmitted.listen(value => admissionStates.push(value));
    await manager.connect();

    expect(fetchMock.mock.calls).toEqual([
      ["http://localhost:8787/api/rooms", { method: "POST" }],
    ]);
    const socket = FakeWebSocket.at(0);
    expect(new URL(socket.url).searchParams.get("roomId")).toBe(createdId);
    expect(admissionStates).not.toContain(true);
    socket.onopen?.();
    expect(admissionStates).not.toContain(true);
    expect(socketApi.admittedRoomPath.get()).toBeUndefined();
    await socket.onmessage?.({ data: JSON.stringify({ type: "IDENTITY", user: { id: "peer" } }) });
    await socket.onmessage?.({ data: JSON.stringify({ type: "ROOM_JOINED", room: { id: createdId }, users: [] }) });
    expect(admissionStates.at(-1)).toBe(true);
    expect(socketApi.admittedRoomPath.get()).toBe(`/r/${createdId}`);
    // A later upload on the already-admitted socket can restore the usable link
    // synchronously instead of waiting for connect(), which correctly no-ops.
    await manager.connect();
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(socketApi.admittedRoomPath.get()).toBe(`/r/${createdId}`);
    unlisten();
    manager.close();
  });

  it("does not resurrect a connection when close races room creation", async () => {
    let resolveCreate!: (response: { ok: boolean; json: () => Promise<{ id: string }> }) => void;
    fetchMock.mockImplementationOnce(() => new Promise(resolve => { resolveCreate = resolve; }));
    const manager = new socketApi.default("ws://localhost:8787/api/websocket", true);
    const connecting = manager.connect();
    manager.close();
    resolveCreate({ ok: true, json: () => Promise.resolve({ id: createdId }) });
    await connecting;
    expect(FakeWebSocket.instances).toHaveLength(0);
    expect(socketApi.roomId.get()).toBeUndefined();
  });

  it("confirms receipt automatically after every byte arrives and the final stream closes", async () => {
    const close = Promise.withResolvers<undefined>();
    const writer = {write: vi.fn().mockResolvedValue(undefined), close: () => close.promise};
    vi.doMock("streamsaver", () => ({default: {createWriteStream: () => ({getWriter: () => writer})}}));
    const {atom} = await import("nanostores");
    const channel = {readyState: "open", send: vi.fn<(message: string | ArrayBuffer) => void>()};
    const connection = {dataChannel: channel, waitingForFiles: false};
    vi.doMock("../src/lib/webrtc.ts", () => ({connections: atom(new Map([["peer", connection]]))}));
    try {
      const files = await vi.importActual<typeof import("../src/lib/file.ts")>("../src/lib/file.ts");
      socketApi.identity.set({id: "peer"});
      const selection = [new File(["ok"], "hello.txt")];
      files.filesUploaded.set(selection);
      files.createFilesOffer(selection, "peer");
      const message = channel.send.mock.calls[0]?.[0];
      if (typeof message !== "string") throw new Error("Missing offer message");
      const offer: unknown = JSON.parse(message);
      if (!isFileOffer(offer)) throw new Error("Missing offer");
      files.addIncomingFileOffer(offer);
      files.acceptIncomingFileOffer();
      files.acceptIncomingFileOffer();
      expect(channel.send).toHaveBeenCalledTimes(2);
      expect(files.downloading.get()).toBe(true);
      await files.sendFile(offer);
      expect(files.sending.get()).toBe(true);
      files.confirmReceipt("stale", "peer");
      expect(files.filesUploaded.get()).toBe(selection);
      await files.buildFile(new ArrayBuffer(1));
      expect(files.downloadFinished.get()).toBe(false);
      expect(channel.send).toHaveBeenCalledTimes(3);
      const writing = files.buildFile(new ArrayBuffer(1));
      await Promise.resolve();
      expect(files.downloadFinished.get()).toBe(false);
      expect(channel.send).toHaveBeenCalledTimes(3);
      close.resolve(undefined);
      await writing;
      expect(files.downloadFinished.get()).toBe(true);
      expect(channel.send).toHaveBeenLastCalledWith(JSON.stringify({type: FileOfferType.Received, id: offer.id}));
      files.confirmReceipt(offer.id, "peer");
      expect(files.sent.get()).toBe(true);
      expect(files.filesUploaded.get()).toBeNull();
      expect(connection.waitingForFiles).toBe(true);
      expect(files.downloading.get()).toBe(false);
    } finally {
      vi.doUnmock("../src/lib/webrtc.ts");
    }
  });

  it("discards a received offer after signaling loss so it cannot resume", async () => {
    vi.doUnmock("../src/lib/file.ts");
    const writer = { write: vi.fn().mockResolvedValue(undefined), abort: vi.fn().mockResolvedValue(undefined) };
    vi.doMock("streamsaver", () => ({ default: { createWriteStream: () => ({ getWriter: () => writer }) } }));
    vi.resetModules();
    const api = await import("../src/lib/socket.ts");
    const files = await import("../src/lib/file.ts");
    api.roomId.set(createdId);
    const manager = new api.default("ws://localhost:8787/api/websocket");
    await manager.connect();
    const socket = FakeWebSocket.at(-1);
    await socket.onmessage?.({ data: JSON.stringify({ type: "ROOM_JOINED", room: { id: createdId }, users: [] }) });
    files.addIncomingFileOffer({ id: "offer", from: "peer", to: "receiver", type: FileOfferType.Offer, files: [{ name: "file", size: 10, mime: "text/plain" }], currentFile: 0 });
    expect(files.currentFileOffer.get()).not.toBeNull();
    files.downloading.set(true);
    await files.buildFile(new ArrayBuffer(2));
    socket.onclose?.();
    expect(files.currentFileOffer.get()).toBeNull();
    expect(writer.abort).toHaveBeenCalledOnce();
    expect(api.connectionNotice.get()).toMatch(/restart/i);
    manager.close();
    vi.doMock("../src/lib/file.ts", () => ({ interruptTransfers: vi.fn() }));
  });
});
