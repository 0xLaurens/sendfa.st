<script lang="ts">
    import type {HTMLButtonAttributes} from "svelte/elements";
    import type {VariantProps} from "class-variance-authority";
    import {cn} from "cn";
    import {buttonVariants} from "./button-variants";
    let {children, class: className, variant = "default", type = "button", ...props}: HTMLButtonAttributes & {
        variant?: VariantProps<typeof buttonVariants>["variant"];
    } = $props();
</script>

<button {...props} {type} class={cn(buttonVariants({variant}), className)} data-slot="button" data-variant={variant}>{@render children?.()}</button>
