<script lang="ts">
    import {onMount} from "svelte";
    import {toast, Toaster} from "svelte-sonner";
    import toasts, {closeToast, triggerTimeouts} from "../../lib/toast.ts";

    onMount(() => {
        triggerTimeouts();
        return toasts.subscribe((current, previous = []) => {
            for (const item of current) {
                if (!previous.some(({id}) => id === item.id)) {
                    toast[item.type](item.title, {
                        id: item.id,
                        description: item.description,
                        duration: Infinity,
                        onDismiss: () => closeToast(item.id),
                    });
                }
            }
            for (const {id} of previous) {
                if (!current.some(item => item.id === id)) toast.dismiss(id);
            }
        });
    });
</script>

<Toaster position="top-right" style="--normal-bg: var(--card); --normal-text: var(--card-foreground); --normal-border: var(--border)"/>
