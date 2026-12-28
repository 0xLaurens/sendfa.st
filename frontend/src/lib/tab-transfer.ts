// Only approved peers know this room ID. Never use the six-digit invitation here.
export function connectTabs(roomId: string, ready: (channel: BroadcastChannel) => void,
    receive: (files: File[], channel: BroadcastChannel) => void,
    progress?: (state: "download-started" | "download-received" | "download-failed") => void) {
    const channel = new BroadcastChannel(`sendfast:${roomId}`);
    channel.onmessage = ({data}: MessageEvent<unknown>) => {
        if (data === "hello" || data === "ready") {
            if (data === "hello") channel.postMessage("ready");
            ready(channel);
        } else if (Array.isArray(data) && data.length && data.every(file => file instanceof File)) {
            receive(data, channel);
        } else if (data === "download-started" || data === "download-received" || data === "download-failed") {
            progress?.(data);
        }
    };
    channel.postMessage("hello");
    return () => {
        channel.onmessage = null;
        channel.close();
    };
}
