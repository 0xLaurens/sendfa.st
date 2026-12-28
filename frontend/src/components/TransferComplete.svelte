<script lang="ts">
    import {HeartIcon} from "lucide-svelte";
    import {buttonVariants} from "./ui/button-variants";
    import TransferVisual from "./TransferVisual.svelte";

    let {heading = "h2"}: {heading?: "h1" | "h2"} = $props();
</script>

<div class="flex w-full max-w-xl flex-col items-center gap-3 text-center">
    <TransferVisual state="finished"/>
    <svelte:element this={heading} class="text-3xl tracking-tight">Transfer complete</svelte:element>
    <p class="text-muted-foreground">Donations help keep Sendfa.st running.</p>
    <a href="/donate" class={buttonVariants({className: "min-h-11"})}>
        <HeartIcon aria-hidden="true"/> Donate
    </a>
</div>
