const svgNamespace = 'http://www.w3.org/2000/svg'
const elements = new Set(('svg g defs title desc style a symbol use marker path rect circle ellipse line polyline polygon ' +
  'text tspan textpath clippath mask lineargradient radialgradient stop pattern filter ' +
  'fegaussianblur feoffset feblend fecolormatrix fecomponenttransfer fefuncr fefuncg fefuncb fefunca ' +
  'femerge femergenode feflood fecomposite fedropshadow').split(' '))
const localReference = /^#[\w:.-]+$/u
const safeFunctions = new Set(('rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix ' +
  'var calc min max clamp translate translatex translatey scale scalex scaley rotate skewx skewy matrix drop-shadow').split(' '))

function safeCss(css: string) {
  if (/[\\@]/.test(css)) return false
  const withoutReferences = css.replace(/\burl\(\s*(['"]?)(#[\w:.-]+)\1\s*\)/gi, '')
  return [...withoutReferences.matchAll(/([\w-]+)\s*\(/g)].every(([, name]) => safeFunctions.has(name!.toLowerCase()))
}

function sanitizeStylesheet(css: string) {
  if (safeCss(css)) return css
  if (/@import\b|\\/i.test(css) || typeof CSSStyleSheet === 'undefined'
    || typeof CSSStyleSheet.prototype.replaceSync !== 'function') return ''
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  // The sheet stays detached. Serialize ordinary selector rules with safe
  // property values, leaving out at-rules and nested styles.
  return [...sheet.cssRules].flatMap(rule => {
    if (!(rule instanceof CSSStyleRule)) return []
    const declarations = [...rule.style].flatMap(property => {
      const value = rule.style.getPropertyValue(property)
      if (!safeCss(value)) return []
      return [`${property}:${value}${rule.style.getPropertyPriority(property) ? ' !important' : ''}`]
    })
    return declarations.length ? [`${rule.selectorText}{${declarations.join(';')}}`] : []
  }).join('')
}

// Export the same self-contained SVG used for the img preview. Keep URI
// references restricted to this SVG, and never mount this document in the page.
export function prepareDiagramSvg(svg: string) {
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = parsed.documentElement
  if (root.localName !== 'svg' || root.namespaceURI !== svgNamespace || parsed.querySelector('parsererror')) {
    throw new Error('无效的 SVG。')
  }
  const instructions = parsed.createTreeWalker(root, NodeFilter.SHOW_PROCESSING_INSTRUCTION)
  const removeInstructions: Node[] = []
  for (let node = instructions.nextNode(); node; node = instructions.nextNode()) removeInstructions.push(node)
  removeInstructions.forEach(node => node.parentNode?.removeChild(node))
  for (const element of [root, ...root.querySelectorAll('*')]) {
    const tag = element.localName.toLowerCase()
    if (element.namespaceURI !== svgNamespace || !elements.has(tag)) {
      element.remove()
      continue
    }
    if (tag === 'style') {
      const css = sanitizeStylesheet(element.textContent || '')
      if (!css) {
        element.remove()
        continue
      }
      element.textContent = css
    }
    for (const attr of [...element.attributes]) {
      const name = attr.localName.toLowerCase()
      const value = attr.value.trim()
      if (attr.namespaceURI === 'http://www.w3.org/2000/xmlns/') continue
      const reference = name === 'href'
      if (name.startsWith('on') || name === 'base' || name === 'src' || name === 'data'
        || (reference && (tag === 'a' || !localReference.test(value)))
        || (attr.namespaceURI && !(reference && attr.namespaceURI === 'http://www.w3.org/1999/xlink'))
        || ((name === 'style' || /url\s*\(|\\/i.test(value)) && !safeCss(value))) {
        element.removeAttributeNode(attr)
      }
    }
  }
  const viewBox = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  const width = viewBox?.[2] || 0
  const height = viewBox?.[3] || 0
  if (width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height)) {
    // Mermaid commonly emits width="100%" and relies on the host browser for sizing.
    if (!/^\d+(?:\.\d+)?(?:px)?$/.test(root.getAttribute('width') || '')) root.setAttribute('width', String(width))
    if (!/^\d+(?:\.\d+)?(?:px)?$/.test(root.getAttribute('height') || '')) root.setAttribute('height', String(height))
  }
  return {
    svg: new XMLSerializer().serializeToString(root),
    width,
    title: root.querySelector('title')?.textContent
  }
}

export function diagramFilename(filename?: string) {
  const base = (typeof filename === 'string' ? filename : '').normalize('NFKC')
    .replace(/\.svg$/i, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 70)
  return `mermaid${base ? '-' + base : ''}.svg`
}
