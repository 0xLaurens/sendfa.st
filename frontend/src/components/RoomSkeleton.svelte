<script lang="ts">
    import {QrCodeIcon} from "lucide-svelte";
</script>

<div role="status" class="flex flex-col items-center gap-4 motion-safe:animate-pulse">
    <span class="sr-only">Connecting to room…</span>
    <div class="grid size-40 place-items-center rounded-xl bg-neutral-100">
        <QrCodeIcon class="size-16 text-neutral-300" aria-hidden="true"/>
    </div>
    <div class="flex w-full gap-2" aria-hidden="true">
        <div class="h-9 flex-1 rounded-full bg-neutral-100"></div>
        <div class="size-9 rounded-full bg-neutral-100"></div>
    </div>
</div>
