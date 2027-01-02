<script lang="ts">
    import {onMount, tick} from "svelte";
    import {qr} from "@svelte-put/qr/svg";
    import {PinInput, REGEXP_ONLY_DIGITS} from "bits-ui";
    import {FileIcon, Plus, Send, Upload, X} from "lucide-svelte";
    import TransferVisual from "./TransferVisual.svelte";
    import TransferComplete from "./TransferComplete.svelte";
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
    const link = $derived(code && `${location.origin}/send#${code}`);
    const expires = $derived($pending?.expires ?? $invitation?.expires);
    const seconds = $derived.by(() => {
        if (expires == null) return 300;
        return Math.min(300, Math.max(0, Math.ceil((expires - now) / 1000)));
    });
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

<section class={["mx-auto grid w-full max-w-5xl grid-cols-1 justify-items-center gap-5 pt-[clamp(0.5rem,calc(50svh-22rem),10rem)] pb-12 text-center sm:gap-8",
    (choosing || connected) && "max-sm:min-h-0 max-sm:grow max-sm:pt-2 max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]",
    choosing && "chooser max-sm:grid-rows-[1fr_auto]"]}>
        {#if choosing}
            <div role="group" aria-label="Transfer direction" class="flex rounded-full bg-neutral-100 p-1 max-sm:order-last max-sm:w-[min(22rem,90%)] max-sm:[&>button]:flex-1 max-sm:[&>button]:h-12">
                <Button aria-pressed={!receiving} variant="ghost" class="h-11 w-28 transition-none aria-pressed:bg-primary aria-pressed:text-primary-foreground sm:h-10"
                    onclick={() => {
                        if (requesting || !manager?.getWebSocket()) start(false);
                        else receiving = false;
                    }}>Send</Button>
                <Button aria-pressed={receiving} variant="ghost" class="h-11 w-28 transition-none aria-pressed:bg-primary aria-pressed:text-primary-foreground sm:h-10"
                    onclick={() => receiving = true}>Receive</Button>
            </div>
        {/if}
    <div class={["grid w-full grid-cols-1 justify-items-center gap-5 px-5 sm:gap-8",
        choosing && "max-sm:overflow-y-auto max-sm:pb-2 max-sm:grid-rows-[minmax(2rem,1fr)_auto_1fr] max-sm:items-end",
        choosing && !receiving && drafts.length > 0 && "has-files",
        connected && "max-sm:flex max-sm:flex-col max-sm:items-center max-sm:overflow-y-auto"]}>
        {#if !choosing && !connected}
            <div class="grid min-h-12"><TransferVisual state={visual}/></div>
        {/if}
        <h1 tabindex="-1" bind:this={heading} class={["outline-none", connected && "sr-only", !connected && "text-3xl tracking-tight sm:text-5xl"]}>
            {#if $connectionError}{$connectionError}
            {:else if $roomAdmitted && !ready}Opening file transfer…
            {:else if $roomAdmitted}File transfer
            {:else if expired}Code expired
            {:else if $pending}Check both devices
            {:else if receiving}Enter their code
            {:else}Share this code{/if}
        </h1>
        {#if $connectionError || expired}
            <Button onclick={() => start(receiving)}>{#if receiving}Try again{:else}Get new code{/if}</Button>
        {:else if $roomAdmitted && !ready}
            <Button variant="outline" onclick={() => start(receiving)}>Cancel</Button>
        {:else if $roomAdmitted}
            {#if incoming || !selection.length}
                <div class="grid w-full shrink-0 justify-items-center gap-5 max-sm:my-auto sm:contents">
                    {#if incoming}
                        <FileReceiver paired/>
                    {:else if sendComplete}
                        <div role="status" class="w-full max-w-xl">
                            <TransferComplete/>
                        </div>
                    {:else if receiving}
                        <TransferVisual state="waiting"/>
                        <p role="status">Waiting for files…</p>
                    {:else}
                        <div class="grid justify-items-center gap-5 sm:hidden">
                            <TransferVisual state="offered"/>
                            <p role="status">Connected to {peer?.device_name ?? "the other device"}</p>
                        </div>
                    {/if}
                </div>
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
            <div class="share-code grid grid-rows-[minmax(1em,auto)_auto_min(12rem,24dvh)] justify-items-center gap-3 text-[clamp(3rem,16vw,4.25rem)] sm:grid-rows-[minmax(1em,auto)_auto_10rem]">
                {#if code}
                    <p class="font-heading leading-none font-semibold tabular-nums">{code.slice(0,3)} {code.slice(3)}</p>
                {:else}
                    <div role="status" class="flex items-center gap-[0.25em] motion-safe:animate-pulse">
                        <span class="sr-only">Getting a code…</span>
                        {#each [1, 2] as group (group)}
                            <span class="h-[0.75em] w-[1.65em] rounded-md bg-neutral-200"></span>
                        {/each}
                    </div>
                {/if}
                <div class="flex min-h-9 items-center gap-2 text-base text-neutral-600 sm:text-sm">
                    <svg aria-hidden="true" viewBox="0 0 20 20" class="size-5 -rotate-90" fill="none" stroke-width="2.5">
                        <circle cx="10" cy="10" r="8" stroke="#e5e5e5"/>
                        <circle cx="10" cy="10" r="8" stroke="currentColor" pathLength="300" stroke-dasharray="{seconds} 300"/>
                    </svg>
                    <span class="tabular-nums">Expires in {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2,"0")}</span>
                    <ShareButton {link}/>
                </div>
                {#if code}
                    <svg role="img" aria-label="Scan to request a connection" class="h-full aspect-square" use:qr={{data:link}}/>
                {:else}
                    <div aria-hidden="true" class="h-full aspect-square rounded-md bg-neutral-200 motion-safe:animate-pulse"></div>
                {/if}
            </div>
            {@render files()}
        {/if}
    </div>
</section>

{#snippet files()}
    <div class={["grid w-full max-w-xl shrink-0 grid-cols-1 gap-4 text-left",
        choosing && "file-selection",
        choosing && selection.length > 0 && "has-files",
        connected && selection.length > 0 && !incoming && "max-sm:my-auto",
        connected && drafts.length > 0 && !incoming && "max-sm:grow max-sm:grid-rows-[1fr_auto_1fr]"]}>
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
            <div class="flex flex-wrap items-center justify-between gap-2 self-end">
                <h2 class={["tracking-tight", connected && !incoming && !outgoing && "text-3xl sm:text-4xl", (!connected || incoming || outgoing) && "text-xl"]}>
                    {selection.length} file{#if selection.length !== 1}s{/if}
                    {#if !outgoing} selected{/if}
                </h2>
                {#if !outgoing}
                    <Button variant="ghost" class="min-h-11 px-2" onclick={() => picker?.click()}><Plus/> Add files</Button>
                {/if}
            </div>
            <ul class={["max-h-[36svh] divide-y overflow-y-auto border-y", choosing && "max-sm:max-h-none"]}>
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
                <Button class="h-12 max-sm:w-full max-sm:max-w-sm" onclick={() => picker?.click()}><Upload/> Choose files</Button>
                <p class="text-sm text-neutral-600 max-sm:hidden">Or drop files anywhere on this page.</p>
            </div>
        {/if}
        {#if drafts.length && $roomAdmitted}
            <Button class="min-h-11 self-end max-sm:h-12 sm:justify-self-end" onclick={() => {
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

<style>
    @media (width < 40rem) {
        section :global([data-slot="button"]) {
            font-size: 1rem;
        }
    }

    @media (width < 40rem), (orientation: landscape) and (height <= 32rem) {
        .chooser > .has-files {
            grid-template-rows: auto auto minmax(9rem, 1fr);
            gap: 0.5rem;
            padding-bottom: 0;
        }
        .file-selection.has-files {
            grid-template-rows: auto minmax(0, 1fr) auto;
            height: 100%;
            min-height: 0;
            gap: 0.25rem;
        }
    }

    @media (orientation: landscape) and (height <= 32rem) {
        .chooser {
            flex: 1;
            min-height: 0;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            grid-template-rows: auto 1fr auto;
            gap: 0.5rem;
            padding: 0.5rem 1rem;
            overflow-y: auto;
        }
        .chooser > div:last-child {
            display: contents;
        }
        .chooser > [role="group"] {
            grid-area: 3 / 2;
        }
        .chooser h1 {
            grid-area: 1 / 1;
            font-size: 1.5rem;
            line-height: 2rem;
        }
        .chooser form {
            grid-area: 1 / 2 / 3;
            align-self: center;
        }
        .chooser:has(form) h1 {
            grid-row: 1 / 4;
            align-self: center;
        }
        .share-code {
            grid-area: 2 / 1 / 4;
            align-self: center;
            grid-template-rows: 1em auto clamp(5rem, 32dvh, 9rem);
            font-size: 2.5rem;
            gap: 0.25rem;
        }
        .file-selection {
            grid-area: 1 / 2 / 3;
            align-self: center;
        }
    }
</style>
