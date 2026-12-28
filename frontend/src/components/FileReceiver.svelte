<script lang="ts">
    import {buttonVariants} from "./ui/button-variants";
    import Button from "./ui/Button.svelte";
    import {formatFileSize} from "../util/filesize.ts";
    import {
        ChevronDownIcon, ChevronUpIcon, DownloadIcon,
        FileAudioIcon,
        FileIcon,
        FileVideoIcon,
        ImageIcon,
    } from "lucide-svelte";
    import TransferVisual from "./TransferVisual.svelte";
    import DonationPrompt from "./DonationPrompt.svelte";
    import TransferStatus from "./TransferStatus.svelte";
    import {onDestroy, onMount} from "svelte";
    import WebsocketManager, {
        checkedRoomCode,
        connectionError,
        connectionNotice,
        downloadCancelled,
        isConnected, room,
        roomAdmitted, roomExists, roomId,
    } from "../lib/socket.ts";
    import {acceptIncomingFileOffer, currentFileOffer, downloading, downloadFinished} from "../lib/file.ts";

    let manager: WebsocketManager;
    let showAllFiles = $state(false);
    const previewFileLimit = 8;
    const files = $derived($currentFileOffer?.files ?? []);
    const total = $derived(files.reduce((sum, file) => sum + file.size, 0));
    const heading = $derived.by(() => {
        if (paired) return "h2";
        return "h1";
    });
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

<div class="w-full min-w-0 max-w-xl text-left">
    {#if $connectionNotice}<p role="status" class="pb-3">{$connectionNotice}</p>{/if}
    <div aria-live="polite">
        {#if ready && $downloading}
            <div class="mb-5"><TransferStatus message="Downloading…"/></div>
        {:else if ready}
            <div class="mb-5"><TransferVisual state="ready"/></div>
            <header class="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <svelte:element this={heading} class="text-3xl tracking-tight sm:text-4xl">{files.length} file{#if files.length !== 1}s{/if} ready</svelte:element>
                    {#if !paired || files.length > 1}
                        <p class="mt-1 text-sm text-muted-foreground">{formatFileSize(total)} total</p>
                    {/if}
                </div>
                <Button disabled={!$roomAdmitted} onclick={acceptIncomingFileOffer} class="min-h-11">
                    <DownloadIcon/> {#if files.length === 1}Download{:else}Download all{/if}
                </Button>
            </header>
        {:else}
            <div class="flex flex-col items-center gap-3 text-center">
                {#if $downloadFinished}
                    <TransferVisual state="finished"/>
                    <svelte:element this={heading} class="text-3xl tracking-tight">Transfer complete</svelte:element>
                    <DonationPrompt/>
                {:else if $downloadCancelled || $connectionError || ($isConnected && $checkedRoomCode && (!$roomExists || $room?.user_count === 1))}
                    {#if $downloadCancelled}
                        <TransferVisual state="cancelled"/>
                    {:else}
                        <TransferVisual state="error"/>
                    {/if}
                    <svelte:element this={heading} class="text-3xl tracking-tight [overflow-wrap:anywhere]">
                        {#if $downloadCancelled}The sender cancelled the download
                        {:else if $connectionError}{$connectionError}
                        {:else}Invalid link{/if}
                    </svelte:element>
                    <a href="/" class={buttonVariants({variant: "outline", className: "min-h-11"})}>Return to homepage</a>
                {:else}
                    {#if !$isConnected || !$checkedRoomCode}
                        <TransferVisual state="connecting"/>
                    {:else}
                        <TransferVisual state="waiting"/>
                    {/if}
                    <svelte:element this={heading} class="text-3xl tracking-tight">
                        {#if !$isConnected || !$checkedRoomCode}Setting up the connection
                        {:else}Waiting for files…{/if}
                    </svelte:element>
                {/if}
            </div>
        {/if}
    </div>
    {#if ready}
        <div class="max-h-[55svh] overflow-y-auto border-y">
                <ul id="offered-files" class="divide-y">
                    {#each visibleFiles as file (file)}
                        {@const Icon = fileIcon(file.mime)}
                        <li class="flex items-center gap-3 py-3">
                            <Icon class="size-10 shrink-0 rounded-lg bg-muted p-2.5" aria-hidden="true"/>
                            <p class="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{file.name}</p>
                            <p class="shrink-0 text-sm tabular-nums text-muted-foreground">{formatFileSize(file.size)}</p>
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
        </div>
    {/if}
</div>
