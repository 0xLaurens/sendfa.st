<script lang="ts">
    import TransferVisual from "./TransferVisual.svelte";

    let {message, waiting = false}: {message: string; waiting?: boolean} = $props();

    function warnBeforeLeaving(event: BeforeUnloadEvent) {
        event.preventDefault();
        event.returnValue = true;
    }
</script>

<svelte:window onbeforeunload={warnBeforeLeaving}/>

<div role="status" class="grid gap-2 text-center">
    {#if waiting}
        <TransferVisual state="offered"/>
    {:else}
        <TransferVisual state="connecting"/>
    {/if}
    <h2 class="text-3xl tracking-tight wrap-anywhere">{message}</h2>
    <p><strong>Keep this tab open</strong> until the transfer finishes.</p>
</div>
