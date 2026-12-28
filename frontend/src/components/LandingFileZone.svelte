<script lang="ts">
    import Button from "./ui/Button.svelte";
    import {cardClass, cardContentClass} from "./ui/card-style";
    import {inputClass} from "./ui/input-style";
    import {UploadIcon, XIcon} from "lucide-svelte";
    import {formatFileSize} from "../util/filesize.js";
    import WebsocketManager, {admittedRoomPath, connectionError, connectionNotice, sendCancelDownload} from "../lib/socket.ts";
    import {onMount} from "svelte";
    import {filesUploaded} from "../lib/file.ts";
    import {selectFiles} from "../lib/webrtc.ts";
    import {truncateFileName} from "../util/truncate.ts";
    import {qr} from "@svelte-put/qr/svg"
    import ShareButton from "./ShareButton.svelte";
    import RoomSkeleton from "./RoomSkeleton.svelte";

    let fileInput: HTMLInputElement;
    let origin = $state("");
    const link = $derived.by(() => {
        if ($admittedRoomPath && origin) return origin + $admittedRoomPath;
        return undefined;
    });
    let isDragging = $state(false);
    let debounceTimer: ReturnType<typeof setTimeout>;
    let manager: WebsocketManager;

    onMount(() => {
        origin = window.location.origin;
        manager = new WebsocketManager(`${import.meta.env.PUBLIC_WS_PROTOCOL}://${import.meta.env.PUBLIC_WS_HOST}/api/websocket`, true);
        void manager.connect();
        return () => {
            filesUploaded.set(null);
            manager.close();
        };
    });

    function handleFilesSelected(files: FileList | null | undefined) {
        if (!files?.length) return;
        selectFiles(Array.from(files));
    }

    function newRoom() {
        manager.close();
        void manager.connect();
    }

    function cancelUpload() {
        sendCancelDownload(manager.getWebSocket());
        filesUploaded.set(null);
        newRoom();
    }

    let dragCounter = 0;

    function setDragging(value: boolean) {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => { isDragging = value; }, 100);
    }

    function handleDragEnter(event: DragEvent): void {
        event.preventDefault();
        dragCounter++;
        setDragging(true);
    }

    function handleDragLeave(event: DragEvent): void {
        event.preventDefault();
        dragCounter--;
        if (dragCounter === 0) {
            setDragging(false);
        }
    }

    function handleDragOver(event: DragEvent): void {
        event.preventDefault();
    }

    function handleDrop(event: DragEvent): void {
        event.preventDefault();
        dragCounter = 0;
        setDragging(false);
        handleFilesSelected(event.dataTransfer?.files);
    }
</script>


<svelte:window
        ondragenter={handleDragEnter}
        ondragleave={handleDragLeave}
        ondragover={handleDragOver}
        ondrop={handleDrop}
/>

{#if isDragging && !$filesUploaded}
    <div class="fixed inset-4 z-50 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 flex items-center justify-center"
         onclick={() => {setDragging(false)}}
         role="button"
         tabindex="0"
         onkeydown={(e) => {if (e.key === "Escape") setDragging(false)}}
    >
        <h3 class="text-4xl text-center">Drop files anywhere.</h3>
    </div>
{/if}

<div class="w-full min-w-0 max-w-sm">
    <input bind:this={fileInput} onchange={() => {
        handleFilesSelected(fileInput.files);
        fileInput.value = "";
    }} class="hidden" type="file" multiple>

    <div data-slot="card" class={cardClass}>
        <div data-slot="card-content" class="{cardContentClass} flex flex-col gap-4">
            {#if $connectionError}
                <div class="grid min-h-[212px] place-items-center">
                    <p role="alert">{$connectionError}</p>
                    <Button variant="outline" onclick={newRoom}>Create new room</Button>
                </div>
            {:else if link}
                <svg aria-label="Sharing link QR code" role="img" class="size-40 self-center" use:qr={{data: link}}/>
                <div class="flex items-center gap-2">
                    <input data-slot="input" aria-label="Sharing link" class="{inputClass} flex-1"
                           readonly value={link} onclick={(event) => event.currentTarget.select()}>
                    <ShareButton {link}/>
                </div>
            {:else}
                <RoomSkeleton/>
            {/if}
            <p class="text-muted-foreground">Share the link or scan the code.<br>Keep this tab open while sending.</p>
            <Button onclick={() => fileInput.click()} class="w-full">
                <UploadIcon class="size-5"/>
                {#if $filesUploaded}Change files{:else}Choose files{/if}
            </Button>
            <div class="flex min-h-10 items-center justify-center gap-2" aria-live="polite">
                {#if $filesUploaded}
                    <span class="truncate">
                        {#if $filesUploaded.length > 1}
                            {$filesUploaded.length} files
                        {:else}
                            {truncateFileName($filesUploaded[0]?.name)}
                        {/if}
                    </span>
                    <span class="shrink-0 text-muted-foreground">{formatFileSize($filesUploaded.reduce((total, file) => total + file.size, 0))}</span>
                    <Button onclick={cancelUpload} variant="outline" class="size-9 p-0" aria-label="Cancel upload" title="Cancel upload">
                        <XIcon/>
                    </Button>
                {:else}
                    <p class="text-muted-foreground">Or drop files anywhere on this page.</p>
                {/if}
            </div>
            {#if $connectionNotice}<p role="status">{$connectionNotice}</p>{/if}
        </div>
    </div>
</div>
