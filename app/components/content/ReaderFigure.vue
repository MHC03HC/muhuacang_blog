<script setup lang="ts">
import { readerUrl } from '~/utils/readerUrl'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ src?: string, alt?: string, title?: string, number?: string | number, caption?: string,
  source?: string, sourceUrl?: string, width?: string | number, height?: string | number }>()
const sourceLink = computed(() => readerUrl(props.sourceUrl, true))
</script>

<template>
  <figure class="article-figure">
    <ProseImg :src="src" :alt="alt" :title="title" :width="width" :height="height" />
    <figcaption v-if="number != null || caption || $slots.default || source || sourceLink">
      <strong v-if="number != null">图 {{ number }}</strong>{{ caption ? ' ' + caption : '' }}
      <slot />
      <span v-if="source || sourceLink" class="figure-source">
        来源
        <a v-if="sourceLink" :href="sourceLink" target="_blank" rel="noopener noreferrer">{{ source || '原始页面' }}</a>
        <template v-else>{{ source }}</template>
      </span>
    </figcaption>
  </figure>
</template>
