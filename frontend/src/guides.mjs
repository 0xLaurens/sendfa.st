/**
 * @param {"phone"|"computer"|"link"|"scan"|"archive"|"video"|"files"|"download"} icon
 * @param {string} title
 * @param {string} text
 */
function step(icon, title, text) {
    return {icon, title, text};
}

export const guides = [
    {
        slug: "iphone-to-pc",
        title: "Transfer files from iPhone to PC",
        description: "Move photos, videos and documents from your iPhone to a Windows PC using Safari and your desktop browser. No USB cable or iCloud setup required.",
        steps: [
            step("phone", "Choose files on iPhone", "On your iPhone, tap Send files. Pick photos from your library or browse Files for a document."),
            step("link", "Send yourself the link", "Send the link to yourself in a message you can open on Windows. Keep Safari open on your iPhone."),
            step("computer", "Download on Windows", "Open the link on your PC and start the download. Press Ctrl+J in Edge or Chrome to find the saved files."),
        ],
        faq: [
            ["Why won’t a photo open in Windows?", "Check the extension. Some iPhone photos use HEIC. If Windows asks for a codec, install HEIF support or export a JPEG copy on your phone before sending."],
            ["What if the transfer stops when my iPhone locks?", "Unlock your phone and bring Safari back to the foreground. If the connection closed, select the files again and open the new link on your PC."],
        ],
    },
    {
        slug: "android-to-pc",
        title: "Transfer files from Android to PC",
        description: "Copy files from an Android phone to Windows over a browser connection. You can leave the phone plugged into its charger instead of connecting it to your PC.",
        steps: [
            step("phone", "Choose files on Android", "Tap Send files on Android. In the file picker, look under Downloads for saved documents or DCIM/Camera for camera photos."),
            step("link", "Send yourself the link", "Share the link through a chat you can access on your computer. Return to the sending tab and keep the phone awake."),
            step("computer", "Download on your PC", "Open the link in your PC browser and download the files. Use the browser’s Downloads menu to open their folder."),
        ],
        faq: [
            ["Why is a file missing from the picker?", "An app may keep its files in private storage. Use the app’s export or save option to put a copy in Downloads first."],
            ["Can I send files back to Android?", "Yes. Start on the PC and select your files. Scan the displayed QR code with your phone, open the link and download the files."],
        ],
    },
    {
        slug: "iphone-to-android",
        title: "Send files from iPhone to Android",
        description: "Share photos and videos between iPhone and Android with a QR code. Both phones use their browsers, so you don’t need a shared messaging app.",
        steps: [
            step("phone", "Choose files on iPhone", "On the iPhone, tap Send files and choose the items you want to share. Leave the QR code on screen."),
            step("scan", "Scan the QR code", "Point the Android camera at the code and tap the link. If the camera doesn’t recognize it, use Google Lens or share the link directly."),
            step("phone", "Download on Android", "Start the download on Android. Keep both browsers open until it finishes, then look in the Files app under Downloads."),
        ],
        faq: [
            ["Why isn’t the video in my gallery?", "Open it from Downloads first. If your gallery only shows camera folders, move the video to Movies using your file manager."],
            ["Can I send an entire photo album?", "Select multiple photos in the iPhone picker. The files transfer together, but you’ll need to recreate the album on Android."],
        ],
    },
    {
        slug: "send-large-files",
        title: "Send large files for free",
        description: "Share a large recording or project archive without an email attachment limit. Sendfa.st transfers the file between two open browsers.",
        steps: [
            step("archive", "Check storage space", "Check the file size and make sure the receiving device has enough free space. For a folder, create a ZIP archive first."),
            step("link", "Share the file link", "Choose Send files, select the file and give the link to the recipient while they’re online."),
            step("download", "Stay connected", "Have them start the download. Keep both devices awake and connected until the receiving browser finishes saving the file."),
        ],
        faq: [
            ["How large can a file be?", "Sendfa.st sets no file size cap. Browser memory, available storage and connection stability can still limit a transfer. If a batch fails, try one file at a time."],
            ["How long will 5 GB take?", "At a steady 20 Mbps, 5 GB takes about 33 minutes before overhead. The slower of your upload and the recipient’s download sets the ceiling."],
        ],
    },
    {
        slug: "send-videos-without-losing-quality",
        title: "Send videos without losing quality",
        description: "Share a full-resolution video without a chat app compressing it. Sendfa.st sends the file you select without changing its resolution or bitrate.",
        steps: [
            step("video", "Prepare the video", "Find the original recording on your device. If you edited the clip, export it at the quality you want to share."),
            step("link", "Share the video link", "Choose Send files and select the video from your file manager. Paste only the sharing link into your chat."),
            step("download", "Check the download", "Ask the recipient to download the video while your tab stays open. Compare the saved file size and resolution with the source."),
        ],
        faq: [
            ["Can I share a 4K video?", "Yes. A long 4K recording can take several gigabytes, so check the recipient’s storage and use a stable connection."],
            ["Why does the video have sound but no picture?", "The receiving player may lack support for the video codec, such as HEVC. Try a compatible player before converting the file."],
        ],
    },
    {
        slug: "airdrop-alternative",
        title: "An AirDrop alternative for Windows",
        description: "Move files between Windows and nearby phones with a QR code. Sendfa.st works in your browser without Bluetooth pairing or an AirDrop client.",
        steps: [
            step("computer", "Choose files on Windows", "On Windows, choose Send files and select the documents or photos you want on your phone."),
            step("scan", "Scan the QR code", "Scan the QR code on your monitor with your phone’s camera. Check the link before opening it."),
            step("phone", "Download on your phone", "Start the download on your phone and leave the Windows tab open until the files arrive."),
        ],
        faq: [
            ["Will my PC appear in the AirDrop menu?", "No. Open Sendfa.st in a browser to start a separate transfer. The QR code takes the place of selecting a nearby device."],
            ["Do I have to be nearby?", "Only to scan the screen. You can also send the link privately to someone elsewhere if both devices are online and their networks allow a direct connection."],
        ],
    },
    {
        slug: "wetransfer-alternative",
        title: "A free WeTransfer alternative for live transfers",
        description: "Share files while you and your recipient are online together. Sendfa.st uses a live browser connection, so there’s no cloud copy to manage afterward.",
        steps: [
            step("files", "Choose your files", "Check that your recipient is ready to download. Choose Send files and select the files for this handoff."),
            step("link", "Share the link privately", "Send the link privately, for example in your meeting chat. Leave the sending tab open."),
            step("download", "Confirm the download", "Ask the recipient to open the link and download the files. Confirm they’ve saved everything before you close the tab."),
        ],
        faq: [
            ["Can someone download tomorrow after I sign off?", "No. If you need unattended delivery, use a service that stores the files for later retrieval."],
            ["Do I have to enter the recipient’s email?", "No. You choose how to deliver the link. Only share it with intended recipients because anyone with the link may join the transfer."],
        ],
    },
    {
        slug: "share-files-without-registration",
        title: "Share files without registration",
        description: "Send a file without creating an account or entering an email address. The recipient can download it in a browser without signing up either.",
        steps: [
            step("files", "Choose your files", "Choose Send files and select only the items you want the recipient to access."),
            step("scan", "Share the code or link", "Show the QR code to the recipient or send the link in a private message. Keep the page open."),
            step("download", "End sharing after download", "Wait for the recipient to finish downloading, then close the sending tab to end sharing."),
        ],
        faq: [
            ["Can I recover a previous transfer?", "There’s no account history to reopen. If the sender has left, ask them to select the files again and send a fresh link."],
            ["Is an account-free transfer anonymous?", "No. A peer connection can expose network information such as your IP address, and files may contain identifying details. Review filenames and photo location data before sharing."],
        ],
    },
    {
        slug: "p2p-file-transfer",
        title: "Peer-to-peer file transfer online",
        description: "Send files directly between browsers over an encrypted WebRTC data channel. A signaling server helps the browsers connect without storing your files.",
        steps: [
            step("files", "Choose a file", "Choose Send files in the sending browser. Select a file and wait for the sharing link."),
            step("link", "Connect the browsers", "Open the link in the receiving browser. The browsers exchange connection details through the signaling service."),
            step("download", "Download the file", "Start the download on the receiving device. Keep both tabs open while the file travels over the peer connection."),
        ],
        faq: [
            ["Why does the link open but the devices fail to connect?", "A firewall or restrictive network can allow the website to load while blocking WebRTC connections. Try another permitted network or ask your network administrator."],
            ["Can I transfer files offline on my local network?", "Both browsers need access to the signaling service to establish the connection, even when the devices share a Wi-Fi network."],
        ],
    },
];
