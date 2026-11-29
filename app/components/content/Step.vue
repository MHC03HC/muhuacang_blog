<script setup lang="ts">
defineProps<{ title?: string }>()
</script>

<template>
  <li class="article-step">
    <strong v-if="title">{{ title }}</strong>
    <slot />
  </li>
</template>
