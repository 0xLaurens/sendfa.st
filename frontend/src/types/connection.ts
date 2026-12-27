export type Connection = {
    peerConnection: RTCPeerConnection;
    dataChannel?: RTCDataChannel;
    waitingForFiles?: boolean;
    pendingIceCandidates: RTCIceCandidateInit[];
    target: string;
}
