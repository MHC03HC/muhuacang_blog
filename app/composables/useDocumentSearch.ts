import { searchDocuments } from '~/utils/fullTextSearch'

export function useDocumentSearch(query: Ref<string>) {
  const { data, error, status, execute } = useFullTextIndex()
  watch(query, value => {
    if (value && !data.value && status.value !== 'pending') void execute()
  }, { immediate: true })
  const results = computed(() => searchDocuments(data.value || [], query.value))
  return { documents: data, results, error, status, execute }
}
