<script lang="ts">
    import {onMount, tick} from "svelte";
    import {qr} from "@svelte-put/qr/svg";
    import {PinInput, REGEXP_ONLY_DIGITS} from "bits-ui";
    import {CircleCheck, FileIcon, Plus, Send, Upload, X} from "lucide-svelte";
    import TransferVisual from "./TransferVisual.svelte";
    import DonationPrompt from "./DonationPrompt.svelte";
    import TransferStatus from "./TransferStatus.svelte";
    import Button from "./ui/Button.svelte";
    import ShareButton from "./ShareButton.svelte";
    import FileReceiver from "./FileReceiver.svelte";
    import {formatFileSize} from "../util/filesize";
    import WebsocketManager, {connectionError, identity, invitation, pending, room, roomAdmitted, users} from "../lib/socket";
    import {currentFileOffer, downloadFinished, filesUploaded, receiveTabFiles, sending, sent} from "../lib/file";
    import {connectTabs} from "../lib/tab-transfer";
    import {selectFiles, transferReady} from "../lib/webrtc";

    const endpoint = `${import.meta.env.PUBLIC_WS_PROTOCOL}://${import.meta.env.PUBLIC_WS_HOST}/api/pair`;
    let manager: WebsocketManager | undefined;
    let input = $state("");
    let receiving = $state(false);
    let requesting = $state(false);
    let now = $state(Date.now());
    let picker = $state<HTMLInputElement>();
    let heading: HTMLHeadingElement;
    let drafts = $state<File[]>([]);
    const code = $derived($invitation?.code ?? "");
    const link = $derived(`${location.origin}/send#${code}`);
    const expires = $derived($pending?.expires ?? $invitation?.expires);
    const seconds = $derived(Math.min(300, Math.max(0, Math.ceil(((expires ?? now) - now)/1000))));
    const expired = $derived(!$roomAdmitted && !!expires && !seconds && (!receiving || !!$pending));
    const peer = $derived($users[0]);
    let tab = $state<BroadcastChannel>();
    const ready = $derived($transferReady || !!tab);
    const connected = $derived($roomAdmitted && ready && !$connectionError);
    let tabFiles = $state<File[] | null>(null);
    let tabProgress = $state<"download-started" | "download-received">();
    const outgoing = $derived($filesUploaded ?? tabFiles);
    const incoming = $derived(connected && (!!$currentFileOffer || ($downloadFinished && !outgoing && !drafts.length)));
    const selection = $derived(outgoing ?? drafts);
    const sendComplete = $derived(($sent || tabProgress === "download-received") && !selection.length);
    const device = $derived(peer?.device_name ?? "The other device");

    $effect(() => {
        const from = peer?.id;
        const to = $identity?.id;
        if (!$roomAdmitted || !$room || !from || !to || typeof BroadcastChannel === "undefined") return;
        const close = connectTabs($room.id, channel => tab = channel,
            (files, channel) => receiveTabFiles(files, from, to, channel), progress => {
                if (!tabFiles) return;
                if (progress === "download-failed") {
                    connectionError.set("Transfer interrupted. Reconnect and try again.");
                    return;
                }
                tabProgress = progress;
                if (progress === "download-received") tabFiles = null;
            });
        return () => {
            close();
            tab = undefined;
            tabFiles = null;
            tabProgress = undefined;
        };
    });
    const choosing = $derived(!$roomAdmitted && !$pending && !expired && !$connectionError);
    const visual = $derived.by(() => {
        if ($connectionError) return "error";
        if ($roomAdmitted) return "connecting";
        if (expired) return "expired";
        if ($pending) return "verify";
        return "connecting";
    });

    function start(receive: boolean, joinCode = "") {
        manager?.close();
        filesUploaded.set(null);
        receiving = receive;
        input = joinCode;
        requesting = !!joinCode;
        if (!receive || joinCode) {
            let url = endpoint;
            if (joinCode) url += `?code=${joinCode}`;
            manager = new WebsocketManager(url);
            void manager.connect();
        }
    }

    $effect(() => {
        if (!$roomAdmitted || ready) return;
        const timer = setTimeout(() => {
            manager?.close();
            connectionError.set("Couldn’t open a file transfer connection. Try again on the same network.");
        }, 20000);
        return () => clearTimeout(timer);
    });

    onMount(() => {
        const shared = location.hash.slice(1);
        if (/^\d{6}$/.test(shared)) {
            history.replaceState(null, "", location.pathname);
            start(true, shared);
        } else start(shared === "receive");
        const timer = setInterval(() => now = Date.now(), 250);
        return () => {
            clearInterval(timer);
            manager?.close();
            filesUploaded.set(null);
        };
    });

    $effect(() => {
        if (!choosing || receiving) {
            void tick().then(() => {
                if (choosing && receiving) document.getElementById("code")?.focus();
                else heading?.focus();
            });
        }
    });

    function add(files?: FileList | null) {
        if (!files?.length || (receiving && !$roomAdmitted) || outgoing) return;
        downloadFinished.set(false);
        sent.set(false);
        tabProgress = undefined;
        drafts.push(...files);
    }
</script>

<svelte:window ondragover={event => event.preventDefault()} ondrop={event => {
    event.preventDefault();
    add(event.dataTransfer?.files);
}}/>

<div class="mx-auto flex w-full max-w-5xl flex-1 flex-col px-5 pb-28">
    <section class="my-auto grid grid-cols-1 justify-items-center gap-5 py-2 text-center sm:gap-8 sm:py-6">
        {#if choosing}
            <div role="group" aria-label="Transfer direction" class="flex rounded-full bg-neutral-100 p-1">
                <Button aria-pressed={!receiving} variant="ghost" class="h-10 w-28 transition-none aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                    onclick={() => {
                        if (requesting || !manager?.getWebSocket()) start(false);
                        else receiving = false;
                    }}>Send</Button>
                <Button aria-pressed={receiving} variant="ghost" class="h-10 w-28 transition-none aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                    onclick={() => receiving = true}>Receive</Button>
            </div>
        {/if}
        {#if !choosing && !connected}<TransferVisual state={visual}/>{/if}
        <div class={["flex items-center gap-2", connected && "w-full max-w-xl text-left"]}>
        {#if connected}<CircleCheck aria-hidden="true" class="size-5 shrink-0 text-green-700"/>{/if}
        <h1 tabindex="-1" bind:this={heading} class={["outline-none", connected && "font-sans text-sm text-neutral-600 wrap-anywhere", !connected && "text-2xl tracking-tight sm:text-5xl"]}>
            {#if $connectionError}{$connectionError}
            {:else if $roomAdmitted && !ready}Opening file transfer…
            {:else if $roomAdmitted}Connected to {peer?.device_name ?? "device"}
            {:else if expired}Code expired
            {:else if $pending}Check both devices
            {:else if receiving}Enter their code
            {:else}Share this code{/if}
        </h1>
        {#if connected}
            <Button variant="link" class="ml-auto px-1 text-neutral-600" onclick={() => {drafts = []; start(receiving);}}>Disconnect</Button>
        {/if}
        </div>
        {#if $connectionError || expired}
            <Button onclick={() => start(receiving)}>{#if receiving}Try again{:else}Get new code{/if}</Button>
        {:else if $roomAdmitted && !ready}
            <Button variant="outline" onclick={() => start(receiving)}>Cancel</Button>
        {:else if $roomAdmitted}
            {#if incoming}
                <FileReceiver paired/>
            {:else if sendComplete}
                <div role="status" class="grid gap-2">
                    <TransferVisual state="finished"/>
                    <h2 class="text-3xl tracking-tight">Transfer complete</h2>
                    <DonationPrompt/>
                </div>
            {:else if receiving && !selection.length}
                <TransferVisual state="waiting"/>
                <p role="status">Waiting for files…</p>
            {/if}
            {@render files()}
        {:else if $pending}
            <p class="font-heading text-6xl tracking-widest">{$pending.match}</p>
            {#if requesting}
                <p role="status">Waiting for the other device to check this number and approve.</p>
                <Button variant="outline" onclick={() => start(true)}>Cancel request</Button>
            {:else}
                <p>{$pending.device} wants to connect. Only approve if both numbers match.</p>
                <div class="flex flex-wrap justify-center gap-3">
                    <Button variant="outline" onclick={() => start(false)}>Decline</Button>
                    <Button onclick={() => manager?.getWebSocket()?.send(JSON.stringify({type:"APPROVE", id:$pending?.id}))}>Numbers match, approve</Button>
                </div>
            {/if}
        {:else if receiving}
            <form class="grid w-full max-w-sm grid-cols-1 gap-5" onsubmit={event => {
                event.preventDefault();
                if (!requesting && /^\d{6}$/.test(input)) start(true, input);
            }}>
                <PinInput.Root inputId="code" maxlength={6} pattern={REGEXP_ONLY_DIGITS} bind:value={input}
                    class="w-full" aria-label="Six-digit share code" disabled={requesting}
                    pasteTransformer={text => text.replace(/[\s-]/g, "")}>
                    {#snippet children({cells})}
                        <div class="flex w-full items-center gap-1 sm:gap-2" aria-hidden="true">
                            {#each cells as cell, i (cell)}
                                {#if i === 3}<span class="h-0.5 w-3 rounded-full bg-neutral-500"></span>{/if}
                                <PinInput.Cell {cell} class={["grid h-14 flex-1 place-items-center rounded-md border border-neutral-500 text-2xl leading-none tabular-nums",
                                    cell.isActive && "ring-2 ring-ring"]}>
                                    {cell.char ?? ""}
                                    {#if cell.hasFakeCaret}<span class="h-6 w-px bg-foreground"></span>{/if}
                                </PinInput.Cell>
                            {/each}
                        </div>
                    {/snippet}
                </PinInput.Root>
                <Button class="h-12" type="submit" disabled={requesting || input.length !== 6}>
                    {#if requesting}Connecting…{:else}Connect{/if}
                </Button>
            </form>
        {:else}
            {#if code}
                <div class="grid justify-items-center gap-3">
                    <p class="font-heading text-[clamp(3rem,12vw,4.25rem)] leading-none font-semibold tabular-nums">{code.slice(0,3)} {code.slice(3)}</p>
                    <div class="flex items-center gap-2 text-sm text-neutral-600">
                        <svg aria-hidden="true" viewBox="0 0 20 20" class="size-5 -rotate-90" fill="none" stroke-width="2.5">
                            <circle cx="10" cy="10" r="8" stroke="#e5e5e5"/>
                            <circle cx="10" cy="10" r="8" stroke="currentColor" pathLength="300" stroke-dasharray="{seconds} 300"/>
                        </svg>
                        <span class="tabular-nums">Expires in {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2,"0")}</span>
                        <ShareButton {link}/>
                    </div>
                    <svg role="img" aria-label="Scan to request a connection" class="size-36 sm:size-40" use:qr={{data:link}}/>
                </div>
            {:else}<p role="status">Getting a code…</p>{/if}
            {@render files()}
        {/if}
    </section>
</div>

{#snippet files()}
    <div class="grid w-full max-w-xl grid-cols-1 gap-4 text-left">
        {#if outgoing}
            {#if $sending || tabProgress === "download-started"}
                <TransferStatus message="{device} is downloading…"/>
            {:else}
                <TransferStatus waiting message="Waiting for {device} to download…"/>
            {/if}
        {:else}
            <input hidden type="file" multiple bind:this={picker} onchange={({currentTarget}) => {add(currentTarget.files); currentTarget.value = "";}}/>
        {/if}
        {#if selection.length}
            <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class={["tracking-tight", connected && !incoming && !outgoing && "text-3xl sm:text-4xl", (!connected || incoming || outgoing) && "text-xl"]}>
                    {selection.length} file{#if selection.length !== 1}s{/if}
                    {#if !outgoing} selected{/if}
                </h2>
                {#if !outgoing}
                    <Button variant="ghost" class="min-h-11 px-2" onclick={() => picker?.click()}><Plus/> Add files</Button>
                {/if}
            </div>
            <ul class="max-h-[36svh] divide-y overflow-y-auto border-y">
                {#each selection as file, i (i)}
                    <li class="flex items-center gap-3 py-2">
                        <FileIcon aria-hidden="true" class="size-5 shrink-0 text-neutral-600"/>
                        <span class="min-w-0 flex-1 wrap-anywhere font-medium">{file.name}</span>
                        <span class="text-sm whitespace-nowrap text-muted-foreground tabular-nums">{formatFileSize(file.size)}</span>
                        {#if !outgoing}
                            <Button variant="ghost" class="size-10 p-0" aria-label="Remove {file.name}" onclick={async () => {
                                drafts.splice(i,1);
                                await tick();
                                if (document.activeElement === document.body) heading.focus();
                            }}><X/></Button>
                        {/if}
                    </li>
                {/each}
            </ul>
        {:else if incoming || (connected && (receiving || sendComplete))}
            <Button variant="outline" class="min-h-11 justify-self-center" onclick={() => picker?.click()}><Upload/> Choose files to send</Button>
        {:else}
            <div class="grid justify-items-center gap-3 text-center">
                <Button class="h-12" onclick={() => picker?.click()}><Upload/> Choose files</Button>
                <p class="text-sm text-neutral-600 max-sm:hidden">Or drop files anywhere on this page.</p>
            </div>
        {/if}
        {#if drafts.length && $roomAdmitted}
            <Button class="min-h-11 sm:justify-self-end" onclick={() => {
                downloadFinished.set(false);
                if (!$transferReady && tab) {
                    tab.postMessage([...drafts]);
                    tabFiles = drafts;
                }
                else selectFiles([...drafts]);
                drafts = [];
            }}><Send aria-hidden="true"/> Send files</Button>
        {:else if drafts.length}<p role="status" class="text-center text-sm text-neutral-600">Connect to send your selection.</p>{/if}
    </div>
{/snippet}
