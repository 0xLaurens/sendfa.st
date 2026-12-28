import {isRecord} from "./message.ts";

export type FileOffer = {
    id: string
    type: FileOfferType
    from: string
    to: string
    currentFile: number
    files: FileMessage[]
}

export enum FileOfferType {
    Offer = "OFFER", // Offer to send files
    AcceptOffer = "ACCEPT_OFFER", // Accept offer to receive files
    RequestNextFile = "REQUEST_NEXT_FILE", // Request the next file
    ReadyForOffer = "READY_FOR_OFFER", // Ready to receive files
    Received = "RECEIVED",
}

export type FileMessage = {
    name: string
    size: number
    mime: string
}

export function isFileOffer(value: unknown): value is FileOffer {
    if (!isRecord(value) || !Array.isArray(value.files)) return false;
    return (value.type === FileOfferType.Offer || value.type === FileOfferType.AcceptOffer ||
            value.type === FileOfferType.RequestNextFile) &&
        typeof value.id === "string" && typeof value.from === "string" && typeof value.to === "string" &&
        typeof value.currentFile === "number" && Number.isInteger(value.currentFile) &&
        value.currentFile >= 0 && value.currentFile < value.files.length &&
        value.files.every((file: unknown) => isRecord(file) && typeof file.name === "string" &&
            typeof file.size === "number" && file.size >= 0 && typeof file.mime === "string");
}
