<script setup lang="ts">
defineOptions({ inheritAttrs: false })
const props = defineProps<{ title?: string, open?: boolean | string, readerAnchor?: string }>()
const details = useTemplateRef('details')
const isOpen = ref(props.open === true || props.open === '' || props.open === 'true')
</script>

<template>
  <details :id="readerAnchor" ref="details" class="article-details" :open="isOpen"
    @toggle="isOpen = details?.open ?? false" @reading-reveal="isOpen = true">
    <summary>{{ title || '补充说明' }}</summary>
    <div class="article-details-body"><slot /></div>
  </details>
</template>
