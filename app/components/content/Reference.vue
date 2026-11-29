<script setup lang="ts">
import { readerUrl } from '~/utils/readerUrl'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ title?: string, authors?: string, year?: string | number, venue?: string, doi?: string,
  url?: string, citation?: string, bibtex?: string }>()
const { copy: copyCitation, feedback: citationFeedback } = useReaderClipboard('复制引用')
const { copy: copyBibtex, feedback: bibtexFeedback } = useReaderClipboard('复制 BibTeX')
const url = computed(() => readerUrl(props.url, true))
const doiUrl = computed(() => typeof props.doi === 'string' && /^10\.\d{4,9}\/\S+$/u.test(props.doi)
  ? 'https://doi.org/' + props.doi.split('/').map(segment => encodeURIComponent(segment)).join('/') : undefined)
</script>

<template>
  <li class="article-reference">
    <cite v-if="title">
      <a v-if="url" :href="url" target="_blank" rel="noopener noreferrer">{{ title }}</a>
      <template v-else>{{ title }}</template>
    </cite>
    <p v-if="authors || venue || year">{{ [authors, venue, year].filter(Boolean).join(' · ') }}</p>
    <p v-if="doi">
      DOI
      <a v-if="doiUrl" :href="doiUrl" target="_blank" rel="noopener noreferrer">{{ doi }}</a>
      <template v-else>{{ doi }}</template>
    </p>
    <div v-if="citation">
      <p>{{ citation }}</p>
      <button type="button" class="reader-control reader-js" @click="copyCitation(citation)">复制引用</button>
      <span class="reader-copy-status" role="status">{{ citationFeedback }}</span>
    </div>
    <details v-if="bibtex" class="article-details">
      <summary>BibTeX</summary>
      <div class="article-details-body">
        <pre tabindex="0" aria-label="BibTeX，可横向滚动"><code>{{ bibtex }}</code></pre>
        <button type="button" class="reader-control reader-js" @click="copyBibtex(bibtex)">复制 BibTeX</button>
        <span class="reader-copy-status" role="status">{{ bibtexFeedback }}</span>
      </div>
    </details>
    <slot />
  </li>
</template>
