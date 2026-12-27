<script lang="ts">
    import {Tooltip} from "bits-ui";
    import type {Snippet} from "svelte";
    import {buttonVariants} from "./button-variants";

    let {label, onclick, disabled = false, children}: {
        label: string;
        onclick: () => void;
        disabled?: boolean;
        children: Snippet;
    } = $props();
</script>

<Tooltip.Provider>
    <Tooltip.Root>
        <Tooltip.Trigger {onclick} {disabled} type="button" aria-label={label}
                         class={buttonVariants({variant: "outline", size: "icon-lg"})}>
            {@render children()}
        </Tooltip.Trigger>
        <Tooltip.Portal>
            <Tooltip.Content side="bottom" sideOffset={4}
                             class="z-50 rounded-md bg-foreground px-3 py-1.5 text-xs text-background">
                {label}
            </Tooltip.Content>
        </Tooltip.Portal>
    </Tooltip.Root>
</Tooltip.Provider>
