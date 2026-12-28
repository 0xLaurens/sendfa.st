import StreamSaver from "streamsaver";
import {connections} from "./webrtc.ts";
import {type FileOffer, FileOfferType} from "../types/file.ts";
import {connectionError, identity} from "./socket.ts";
import {atom, type WritableAtom} from "nanostores";
import {v4 as uuidv4} from "uuid";

export const filesUploaded: WritableAtom<File[] | null> = atom(null)
const incomingFileOffers: WritableAtom<FileOffer[]> = atom([])
export const currentFileOffer: WritableAtom<FileOffer | null> = atom(null)
const offeredFiles = new Map<string, {files: File[], target: string, remaining: number}>()
export const downloadFinished: WritableAtom<boolean> = atom(false)
export const downloading = atom(false)
export const sending = atom(false)
export const sent = atom(false)
const tabFiles = new WeakMap<FileOffer, {files: File[], channel: BroadcastChannel}>()

export function receiveTabFiles(files: File[], from: string, to: string, channel: BroadcastChannel) {
    const offer = makeOffer(files, from, to)
    tabFiles.set(offer, {files, channel})
    addIncomingFileOffer(offer)
}

export function addIncomingFileOffer(offer: FileOffer) {
    sent.set(false)
    downloadFinished.set(false)
    incomingFileOffers.set([...incomingFileOffers.get(), offer])
    if (currentFileOffer.get() === null) {
        currentFileOffer.set(offer)
    }
}

export function acceptIncomingFileOffer() {
    const offer = currentFileOffer.get()
    if (offer && !downloading.get()) {
        const tab = tabFiles.get(offer)
        if (tab) {
            downloading.set(true)
            tab.channel.postMessage("download-started")
            void downloadTabFiles(offer, tab.files).catch(() => {
                if (currentFileOffer.get() !== offer) return
                tab.channel.postMessage("download-failed")
                interruptTransfers()
                connectionError.set("Transfer interrupted. Reconnect and try again.")
            })
            return
        }
        const connection = connections.get().get(offer.from)
        if (connection && connection.dataChannel) {
            offer.type = FileOfferType.AcceptOffer
            connection.dataChannel.send(JSON.stringify(offer))
            downloading.set(true)
        }
    }
}

async function downloadTabFiles(offer: FileOffer, files: File[]) {
    for (const file of files) {
        if (currentFileOffer.get() !== offer) return
        if (!file.size) {
            await writeChunk(offer, new Uint8Array())
            continue
        }
        const reader = file.stream().getReader()
        try {
            let remaining = file.size
            while (remaining > 0) {
                const {value} = await reader.read()
                if (currentFileOffer.get() !== offer) return
                if (!value) throw new Error("Incomplete file")
                remaining -= value.byteLength
                await writeChunk(offer, value)
            }
        } finally {
            reader.releaseLock()
        }
    }
}

function confirmDownload(offer: FileOffer) {
    const tab = tabFiles.get(offer)
    if (tab) {
        tab.channel.postMessage("download-received")
    } else {
        const channel = connections.get().get(offer.from)?.dataChannel
        if (!channel || channel.readyState !== "open") return
        channel.send(JSON.stringify({type: FileOfferType.Received, id: offer.id}))
    }
    downloading.set(false)
    incomingFileOffers.set(incomingFileOffers.get().slice(1))
    const next = incomingFileOffers.get()[0]
    if (next) {
        currentFileOffer.set(next)
    } else {
        downloadFinished.set(true)
        currentFileOffer.set(null)
    }
}

StreamSaver.mitm = `/StreamSaver/mitm.html?version=2.0.6`;
let stream: WritableStream<Uint8Array> | null
let writer: WritableStreamDefaultWriter<Uint8Array> | null
let accSize = 0
let transferGeneration = 0

export function interruptTransfers() {
    transferGeneration++;
    incomingFileOffers.set([]);
    currentFileOffer.set(null);
    offeredFiles.clear();
    filesUploaded.set(null);
    sending.set(false);
    sent.set(false);
    downloading.set(false);
    downloadFinished.set(false);
    const interruptedWriter = writer;
    writer = null;
    stream = null;
    accSize = 0;
    if (interruptedWriter) void interruptedWriter.abort().catch(() => {});
}

export function requestNextFile(offer: FileOffer) {
    offer.type = FileOfferType.RequestNextFile
    const connection = connections.get().get(offer.from)
    if (connection && connection.dataChannel) {
        connection.dataChannel.send(JSON.stringify(offer))
    }
}

export async function sendFile(fileOffer: FileOffer) {
    const connection = connections.get().get(fileOffer.to)
    const channel = connection?.dataChannel
    if (!channel) return

    const outgoing = offeredFiles.get(fileOffer.id)
    if (!outgoing || outgoing.target !== fileOffer.to) return
    const file = outgoing.files[fileOffer.currentFile]
    if (!file) return;
    sending.set(true)

    // Empty files need a data message too, so the receiver can finish the download.
    if (!file.size) channel.send(new ArrayBuffer(0))
    const stream = file.stream()
    const reader = stream.getReader()

    const CHUNK_SIZE = 16384 // 16KiB chrome being chrome
    channel.bufferedAmountLowThreshold = 1048576 // 1mb

    const readChunk = async () => {
        const {value} = await reader.read()
        if (!value) return
        let buf = value
        while (buf.byteLength) {
            while (channel.bufferedAmount > channel.bufferedAmountLowThreshold) {
                await new Promise(resolve => channel.onbufferedamountlow = resolve)
            }
            const chunk = buf.slice(0, CHUNK_SIZE)
            buf = buf.slice(CHUNK_SIZE)
            channel.send(chunk)
            outgoing.remaining -= chunk.byteLength
        }
        await readChunk()
    }

    await readChunk()
}

export function confirmReceipt(id: string, target: string) {
    const connection = connections.get().get(target)
    const outgoing = offeredFiles.get(id)
    if (!connection || !outgoing || outgoing.target !== target || outgoing.remaining !== 0 ||
        !sending.get() || outgoing.files !== filesUploaded.get()) return
    offeredFiles.delete(id)
    connection.waitingForFiles = true
    sending.set(false)
    filesUploaded.set(null)
    sent.set(true)
}

export async function buildFile(chunk: ArrayBuffer) {
    const offer = currentFileOffer.get()
    if (!offer || tabFiles.has(offer) || !downloading.get()) return
    await writeChunk(offer, new Uint8Array(chunk))
}

async function writeChunk(offer: FileOffer, buffer: Uint8Array) {
    const generation = transferGeneration;
    const file = offer.files[offer.currentFile]
    if (!file) return

    if (!stream) {
        stream = StreamSaver.createWriteStream(file.name, {size: file.size})
        writer = stream.getWriter()
    }

    const size = buffer.byteLength
    await writer?.write(buffer)
    if (generation !== transferGeneration) return;
    accSize += size
    if (accSize > file.size) throw new Error("File exceeds offered size")

    if (accSize === file.size) {
        await writer?.close()
        if (generation !== transferGeneration) return;
        stream = null
        writer = null
        accSize = 0
        if (offer.currentFile === offer.files.length - 1) {
            confirmDownload(offer)
        } else {
            offer.currentFile++
            if (!tabFiles.has(offer)) requestNextFile(offer)
        }
    }
}

function makeOffer(files: File[], from: string, target: string): FileOffer {
    return {
        id: uuidv4(),
        type: FileOfferType.Offer,
        files: files.map(({name, size, type}) => ({name, size, mime: type})),
        from,
        currentFile: 0,
        to: target,
    }
}

export function createFilesOffer(files: File[], target: string) {
    const from = identity.get()?.id;
    if (!from) return;
    const offer = makeOffer(files, from, target)
    offeredFiles.set(offer.id, {files, target, remaining: files.reduce((sum, file) => sum + file.size, 0)})

    const connection = connections.get().get(target)
    if (connection && connection.dataChannel) {
        connection.dataChannel.send(JSON.stringify(offer))
    }
}
