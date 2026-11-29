<script setup lang="ts">
defineOptions({ inheritAttrs: false })
defineProps<{ labels?: Record<string, string>, readerAnchor?: string }>()
</script>

<template>
  <ReadingTabs language-tabs :labels="labels" :reader-anchor="readerAnchor">
    <template v-for="(_, name) in $slots" #[name]>
      <slot :name="name" />
    </template>
  </ReadingTabs>
</template>
