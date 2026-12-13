// Checks the built-in word bank (src/data/vocabBank.js). Run with
// `npm run check:vocab`. Exits with code 1 and lists every problem it finds.
import { VOCAB_CATEGORIES, vocabBank } from '../src/data/vocabBank.js'

const FIELDS = ['id', 'word', 'category', 'thai', 'definition', 'example', 'usageThai', 'ipa', 'sayThai']
const THAI = /[฀-๿]/
const LATIN = /[A-Za-z]/

// Irregular forms that the simple rules below can't make.
const IRREGULAR = {
  forget: ['forgot', 'forgotten', 'forgetting'],
  lend: ['lent'],
}

const problems = []
const fail = (entry, msg) => problems.push(`${entry?.id ?? entry?.word ?? '?'}: ${msg}`)

// Forms of a word or phrase that an example may use instead of the word
// itself. For a phrase ("follow up"), only the first word is inflected.
function wordForms(word) {
  const [head, ...rest] = word.toLowerCase().split(' ')
  const tail = rest.length ? ` ${rest.join(' ')}` : ''
  const heads = new Set([head, `${head}s`, `${head}es`, `${head}ed`, `${head}d`, `${head}ing`])
  if (head.endsWith('e')) heads.add(`${head.slice(0, -1)}ing`)
  if (head.endsWith('y')) {
    heads.add(`${head.slice(0, -1)}ies`)
    heads.add(`${head.slice(0, -1)}ied`)
  }
  const last = head.at(-1)
  if (/[bcdfgklmnprstvz]/.test(last)) {
    heads.add(`${head}${last}ed`)
    heads.add(`${head}${last}ing`)
  }
  for (const form of IRREGULAR[head] ?? []) heads.add(form)
  return [...heads].map((h) => h + tail)
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const containsForm = (text, word) =>
  wordForms(word).some((form) => new RegExp(`(^|[^a-z])${escapeRe(form)}($|[^a-z])`, 'i').test(text))

if (!Array.isArray(vocabBank) || vocabBank.length === 0) {
  console.error('vocabBank is empty or not an array')
  process.exit(1)
}

const seenIds = new Map()
const seenWords = new Map()
const counts = Object.fromEntries(Object.keys(VOCAB_CATEGORIES).map((c) => [c, 0]))

for (const entry of vocabBank) {
  for (const key of Object.keys(entry)) {
    if (!FIELDS.includes(key)) fail(entry, `unknown field "${key}"`)
  }
  let complete = true
  for (const field of FIELDS) {
    const value = entry[field]
    if (typeof value !== 'string' || value.trim() === '') {
      fail(entry, `missing field "${field}"`)
      complete = false
    } else if (value !== value.trim() || /\s{2,}/.test(value)) {
      fail(entry, `"${field}" has extra spaces`)
    }
  }
  // Duplicates are checked even on an incomplete entry.
  const { id, word } = entry
  if (typeof id === 'string') {
    if (seenIds.has(id)) fail(entry, `duplicate id (also at index ${seenIds.get(id)})`)
    seenIds.set(id, vocabBank.indexOf(entry))
  }
  if (typeof word === 'string') {
    const key = word.toLowerCase()
    if (seenWords.has(key)) fail(entry, `duplicate word "${word}" (also ${seenWords.get(key)})`)
    seenWords.set(key, id)
  }
  if (!complete) continue

  const { category, thai, definition, example, usageThai, ipa, sayThai } = entry

  if (!/^bank-[a-z0-9-]+$/.test(id)) fail(entry, `id "${id}" should look like bank-<word>`)
  if (!/^[a-z][a-z' -]*$/.test(word)) fail(entry, `word "${word}" should be lowercase letters`)

  if (!(category in VOCAB_CATEGORIES)) fail(entry, `unknown category "${category}"`)
  else counts[category] += 1

  if (!containsForm(example, word)) fail(entry, `example doesn't contain "${word}" or one of its forms`)
  if (!/^\/[^/]+\/$/.test(ipa)) fail(entry, `IPA "${ipa}" must be wrapped in /…/`)

  if (!THAI.test(thai)) fail(entry, 'thai has no Thai text')
  if (!THAI.test(usageThai)) fail(entry, 'usageThai has no Thai text')
  if (!THAI.test(sayThai) || LATIN.test(sayThai)) fail(entry, `sayThai "${sayThai}" should be Thai script only`)
  if (THAI.test(definition)) fail(entry, 'definition should be English')
  if (!/[.!?]$/.test(definition)) fail(entry, 'definition should end with punctuation')
  if (!/[.!?]["”']?$/.test(example)) fail(entry, 'example should end with punctuation')
}

const summary = Object.entries(counts).map(([c, n]) => `${c} ${n}`).join(', ')
console.log(`${vocabBank.length} words (${summary})`)

if (problems.length) {
  console.error(`\n${problems.length} problem(s):`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}
console.log('Word bank OK')
