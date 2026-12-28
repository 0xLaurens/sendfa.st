<script lang="ts">
    import {clsx} from "clsx";
    import {Laptop, Smartphone, ShieldQuestionMark, LoaderCircle, Clock,
        Unlink, Inbox, CircleCheck, FileDown, FileUp, Ban} from "lucide-svelte";

    const symbols = {
        verify: ShieldQuestionMark,
        connecting: LoaderCircle, expired: Clock, error: Unlink, waiting: Inbox,
        ready: FileDown, offered: FileUp, finished: CircleCheck, cancelled: Ban,
    };
    let {state}: {state: keyof typeof symbols} = $props();
    const SymbolIcon = $derived(symbols[state]);
    const stopped = $derived(["error", "expired", "cancelled"].includes(state));
</script>

<div aria-hidden="true" class="flex items-center justify-center gap-2">
    <Laptop class="size-11" strokeWidth={1.5}/>
    <span class="w-7 border-t-2 border-dotted border-neutral-400"></span>
    <span class={["grid size-10 place-items-center rounded-full bg-neutral-100",
        stopped && "text-red-700", state === "finished" && "text-green-700"]}>
        <SymbolIcon class={clsx("size-6", state === "connecting" && "motion-safe:animate-spin")}/>
    </span>
    <span class="w-7 border-t-2 border-dotted border-neutral-400"></span>
    <Smartphone class="size-9" strokeWidth={1.5}/>
</div>
