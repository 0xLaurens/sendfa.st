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

    let manager: WebsocketManager;
    let showAllFiles = $state(false);
    const previewFileLimit = 8;
    const files = $derived($currentFileOffer?.files ?? []);
    const visibleFiles = $derived.by(() => {
        if (showAllFiles) return files;
        return files.slice(0, previewFileLimit);
    });

    function fileIcon(mime: string) {
        if (mime.startsWith("image/")) return ImageIcon;
        if (mime.startsWith("audio/")) return FileAudioIcon;
        if (mime.startsWith("video/")) return FileVideoIcon;
        return FileIcon;
    }

    const ready = $derived(files.length > 0 && $isConnected && $checkedRoomCode &&
        !$downloadFinished && !$downloadCancelled && !$connectionError);

    interface Props {
        RoomId?: undefined | string;
        paired?: boolean;
    }

    let { RoomId, paired = false }: Props = $props();

    onMount(() => {
        if (paired) return;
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

</script>

<div data-slot="card" class="{cardClass} w-full max-w-lg max-h-dvh sm:max-h-[calc(100dvh-2rem)] sm:py-6">
    <div data-slot="card-content" class="{cardContentClass} flex min-h-0 flex-col gap-4 sm:px-6">
        {#if ready}
            <h1 class="text-2xl sm:text-3xl">{files.length} file{#if files.length !== 1}s{/if} ready</h1>
        {:else}
        <div class="flex items-center space-x-4">
            <div class="bg-neutral-50 p-2 rounded-full">
                <ShareIcon class="h-6 w-6"/>
            </div>
            <div>
                <p class="text-2xl sm:text-3xl font-heading font-medium">File transfer</p>
            </div>
        </div>
        {/if}
        <div class="min-h-0 overflow-y-auto">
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
            {:else if ready}
                <ul id="offered-files">
                    {#each visibleFiles as file (file)}
                        {@const Icon = fileIcon(file.mime)}
                        <li class="flex items-center gap-3 py-2">
                            <Icon class="size-5 shrink-0" aria-hidden="true"/>
                            <div class="min-w-0">
                                <p class="font-medium [overflow-wrap:anywhere]">{file.name}</p>
                                <p class="text-sm text-muted-foreground">{formatFileSize(file.size)}</p>
                            </div>
                        </li>
                    {/each}
                </ul>
                {#if files.length > previewFileLimit}
                    {@const remaining = files.length - previewFileLimit}
                    <Button variant="ghost" class="w-full min-h-11" aria-controls="offered-files" aria-expanded={showAllFiles} onclick={() => showAllFiles = !showAllFiles}>
                        {#if showAllFiles}
                            <ChevronUpIcon/> Show less
                        {:else}
                            <ChevronDownIcon/> Show {remaining} more file{#if remaining !== 1}s{/if}
                        {/if}
                    </Button>
                {/if}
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
        {#if $downloadFinished}
            <a href="/donate" class={buttonVariants({className: "w-full"})}>
                <HeartIcon/> Donate
            </a>
        {:else if ready}
            <footer class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t pt-4">
                <span class="text-muted-foreground">{formatFileSize(files.reduce((total, file) => total + file.size, 0))} total</span>
                <Button disabled={!$roomAdmitted} onclick={acceptIncomingFileOffer} class="min-h-11 gap-2 px-4">
                    <DownloadIcon/> {#if files.length === 1}Download{:else}Download all{/if}
                </Button>
            </footer>
        {/if}
    </div>
</div>
