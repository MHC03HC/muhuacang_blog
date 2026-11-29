<script setup lang="ts">
defineOptions({ inheritAttrs: false })
const props = defineProps<{ label?: string, number?: string | number }>()
const anchor = computed(() => typeof props.label === 'string' && /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,79}$/u.test(props.label)
  ? `eq-${props.label}` : undefined)
</script>

<template>
  <div :id="anchor" class="article-equation">
    <div class="equation-math"><slot /></div>
    <a v-if="number != null && anchor" :href="`#${encodeURIComponent(anchor)}`" :aria-label="`公式 ${number}`">({{ number }})</a>
    <span v-else-if="number != null">({{ number }})</span>
  </div>
</template>
