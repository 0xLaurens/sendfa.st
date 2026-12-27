<script lang="ts">
    import {buttonVariants} from "./ui/button-variants";
    import Button from "./ui/Button.svelte";
    import {cardClass, cardContentClass} from "./ui/card-style";
    import {formatFileSize} from "../util/filesize.ts";
    import {
        ChevronDownIcon, ChevronUpIcon, CircleXIcon, DownloadIcon,
        FileAudioIcon,
        FileIcon,
        FileVideoIcon, FrownIcon, HeartIcon,
        ImageIcon,
        Loader2Icon,
        ShareIcon,
    } from "lucide-svelte";
    import {onDestroy, onMount} from "svelte";
    import WebsocketManager, {
        checkedRoomCode,
        connectionError,
        connectionNotice,
        downloadCancelled,
        isConnected, room,
        roomAdmitted, roomExists, roomId,
    } from "../lib/socket.ts";
    import {acceptIncomingFileOffer, currentFileOffer, downloadFinished} from "../lib/file.ts";
    import {truncateFileName} from "../util/truncate.ts";

    let manager: WebsocketManager;
    let showAllFiles = $state(false);
    const previewFileLimit = 8;

    interface Props {
        RoomId: undefined | string;
    }

    let { RoomId }: Props = $props();

    onMount(() => {
        if (!RoomId) {
            console.error("RoomId is not defined");
        }

        roomId.set(RoomId);
        manager = new WebsocketManager(`${import.meta.env.PUBLIC_WS_PROTOCOL}://${import.meta.env.PUBLIC_WS_HOST}/api/websocket`);
        manager.connect();
    })

    onDestroy(() => {
        manager?.close();
    })

    function acceptFiles() {
        acceptIncomingFileOffer()
    }

</script>

<div data-slot="card" class="{cardClass} relative h-[100dvh] w-screen sm:w-full sm:max-h-[calc(100dvh-2rem)] max-w-lg {($currentFileOffer?.files.length ?? 0) > previewFileLimit ? 'sm:h-[min(100dvh-2rem,40rem)]' : 'sm:h-auto'}">
    <div data-slot="card-content" class="{cardContentClass} flex h-full min-h-0 flex-col gap-6">
        <div class="flex items-center space-x-4">
            <div class="bg-neutral-50 p-2 rounded-full">
                <ShareIcon class="h-6 w-6"/>
            </div>
            <div>
                <p class="text-2xl sm:text-3xl font-heading font-medium">File transfer</p>
            </div>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto pb-28 pr-1">
            {#if $connectionNotice}<p role="status" class="pb-3">{$connectionNotice}</p>{/if}
            {#if $downloadFinished}
                <div>
                <p class="text-xl">Download finished!</p>
                <p class="text-muted-foreground">Please consider donating! It helps the platform running.</p>

            </div>
            {:else if $downloadCancelled}
                <div>
                <CircleXIcon class="w-32 h-32 mx-auto"/>
                <p class="text-xl">Download cancelled</p>
                <p class="text-muted-foreground">The download has been cancelled by the sender. <a class="link link-primary"
                                                                                           href="/">Return to
                    homepage</a></p>
            </div>
            {:else if $connectionError}
                <p class="text-lg text-error">{$connectionError}</p>
            {:else if $isConnected === false || $checkedRoomCode === false}
                <div>
                <div class="flex flex-row gap-3">
                    <Loader2Icon class="animate-spin"/>
                    <p class="text-base-content/70 text-lg">Setting up the connection</p>
                </div>
            </div>
            {:else if $currentFileOffer}
                <div>
                <ul id="offered-files" class="space-y-2">
                    {#each $currentFileOffer.files.slice(0, showAllFiles ? undefined : previewFileLimit) as file (file)}
                        <li class="flex flex-col py-2">
                            <div class="flex items-center justify-between">
                                <div class="flex items-center space-x-3">
                                    {#if file.mime.startsWith("image/")}
                                        <ImageIcon class="h-5 w-5"/>
                                    {/if}
                                    {#if file.mime.startsWith("audio/")}
                                        <FileAudioIcon class="h-5 w-5"/>
                                    {/if}
                                    {#if file.mime.startsWith("video/")}
                                        <FileVideoIcon class="h-5 w-5"/>
                                    {/if}
                                    {#if !file.mime.startsWith("image/") && !file.mime.startsWith("audio/") && !file.mime.startsWith("video/")}
                                        <FileIcon class="h-5 w-5"/>
                                    {/if}
                                    <span class="font-medium">{truncateFileName(file.name)}</span>
                                </div>
                                <span class="text-muted-foreground text-sm">{formatFileSize(file.size)}</span>
                            </div>
                        </li>
                    {/each}
                </ul>
            </div>
            {:else if ($roomExists === false && $checkedRoomCode && $isConnected) || $room?.user_count === 1}
                <div>
                <FrownIcon class="w-32 h-32 mx-auto"/>
                <p class="text-xl">Invalid link</p>
                <p class="text-muted-foreground">The link you received is incorrect. Please try again. <a
                        class="link link-primary" href="/">Return to homepage</a></p>
            </div>
            {:else}
                <div>
                <div class="flex flex-row gap-3">
                    <Loader2Icon class="animate-spin"/>
                    <p class="text-base-content/70 text-lg">Waiting for file(s)...</p>
                </div>
            </div>
            {/if}
        </div>
        {#if $currentFileOffer && $currentFileOffer.files.length > previewFileLimit}
            <Button class="absolute bottom-40 left-1/2 z-10 -translate-x-1/2" aria-controls="offered-files" aria-expanded={showAllFiles} onclick={() => showAllFiles = !showAllFiles}>
                {#if showAllFiles}
                    <ChevronUpIcon class="h-4 w-4"/>
                    Show less
                {:else}
                    <ChevronDownIcon class="h-4 w-4"/>
                    Show {$currentFileOffer.files.length - previewFileLimit} more file{$currentFileOffer.files.length - previewFileLimit === 1 ? "" : "s"}
                {/if}
            </Button>
        {/if}
        {#if $currentFileOffer}
            <div class="flex shrink-0 items-center justify-between rounded-box bg-base-200 px-4 py-3 text-sm text-base-content/70">
                <span>Total files: {$currentFileOffer.files.length}</span>
                <span>Total size: {formatFileSize($currentFileOffer.files.reduce((total, file) => total + file.size, 0))}</span>
            </div>
        {/if}
        <div class="flex shrink-0 flex-col gap-3">
            {#if $downloadFinished}
                <a href="/donate" class={buttonVariants({className: "w-full"})}>
                    <HeartIcon class="h-5 w-5"/>
                    Donate
                </a>
            {:else}
                <Button disabled={!$roomAdmitted || !$currentFileOffer} onclick={acceptFiles} class="w-full">
                    <DownloadIcon class="h-5 w-5"/>
                    Start download
                </Button>
            {/if}
        </div>
    </div>
</div>
