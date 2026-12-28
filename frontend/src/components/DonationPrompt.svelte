<script lang="ts">
    import {HeartIcon} from "lucide-svelte";
    import {buttonVariants} from "./ui/button-variants";
</script>

<p class="text-muted-foreground">Donations help keep Sendfa.st running.</p>
<a href="/donate" class={buttonVariants({className: "min-h-11 justify-self-center"})}>
    <HeartIcon aria-hidden="true"/> Donate
</a>
