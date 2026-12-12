import { stemmer } from '@orama/stemmers/russian'

const functionalWords: Record<string, true> = {
  а: true, без: true, бы: true, в: true, для: true, до: true, и: true, из: true,
  или: true, к: true, как: true, на: true, над: true, не: true, ни: true, но: true,
  о: true, об: true, от: true, по: true, под: true, при: true, с: true, у: true,
  через: true, что: true
}

const negativeWords: Record<string, true> = { без: true, не: true, ни: true, нет: true }
const nonSubjectKeys = functionalWords

export interface IngredientCandidate {
  id: number
  name: string
  inStock: boolean
  excluded?: boolean
}

export function normalizeIngredientName(name: string): string {
  return (
    name
      .normalize('NFKC')
      .toLocaleLowerCase('ru-RU')
      .replaceAll('ё', 'е')
      .match(/[\p{L}\p{N}]+/gu)
      ?.join(' ') ?? ''
  )
}

export function ingredientNameKey(name: string): string[] {
  return normalizeIngredientName(name)
    .split(' ')
    .filter(Boolean)
    .map((word) =>
      /\p{N}/u.test(word) || functionalWords[word] === true ? word : stemmer(word)
    )
    .sort()
}

export function sameIngredientName(left: string, right: string): boolean {
  const leftKey = ingredientNameKey(left)
  const rightKey = ingredientNameKey(right)
  return leftKey.length > 0 && sameTokenMultiset(leftKey, rightKey)
}

export function sameIngredientIdentity(
  leftId: number | null | undefined,
  leftName: string,
  rightId: number | null | undefined,
  rightName: string
): boolean {
  return (leftId != null && rightId != null && leftId === rightId) || sameIngredientName(leftName, rightName)
}

export function findPossibleIngredientCandidate(
  recipeName: string,
  candidates: readonly IngredientCandidate[]
): Pick<IngredientCandidate, 'id' | 'name'> | null {
  const recipeTokens = normalizeIngredientName(recipeName).split(' ').filter(Boolean)
  const recipeKey = ingredientNameKey(recipeName)
  if (recipeKey.length === 0) return null

  const matches = candidates.flatMap((candidate) => {
    if (!candidate.inStock || candidate.excluded) return []


    const candidateTokens = normalizeIngredientName(candidate.name).split(' ').filter(Boolean)
    const candidateKey = ingredientNameKey(candidate.name)
    if (sameTokenMultiset(recipeKey, candidateKey)) return []
    const inclusion =
      isStrictMultisetSubset(recipeKey, candidateKey) || isStrictMultisetSubset(candidateKey, recipeKey)
    if (
      inclusion &&
      sameTokenMultiset(numbers(recipeKey), numbers(candidateKey)) &&
      sameTokenMultiset(negations(recipeKey), negations(candidateKey)) &&
      sharesSubjectToken(recipeKey, candidateKey)
    ) {
      return [{ candidate, rank: 0, differences: Math.abs(recipeKey.length - candidateKey.length) }]
    }

    if (
      sameTokenMultiset(numbers(recipeKey), numbers(candidateKey)) &&
      sameTokenMultiset(negations(recipeKey), negations(candidateKey)) &&
      differsByOneTypo(recipeTokens, candidateTokens)
    ) {
      return [{ candidate, rank: 1, differences: 1 }]
    }

    return []
  })

  matches.sort(
    (left, right) =>
      left.rank - right.rank ||
      left.differences - right.differences ||
      left.candidate.name.localeCompare(right.candidate.name, 'ru-RU') ||
      left.candidate.id - right.candidate.id
  )

  const best = matches[0]?.candidate
  return best ? { id: best.id, name: best.name } : null
}

function sameTokenMultiset(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((token, index) => token === right[index])
}

function isStrictMultisetSubset(smaller: readonly string[], larger: readonly string[]): boolean {
  if (smaller.length === 0 || smaller.length >= larger.length) return false
  let largerIndex = 0
  for (const token of smaller) {
    while (largerIndex < larger.length && larger[largerIndex] < token) largerIndex++
    if (larger[largerIndex] !== token) return false
    largerIndex++
  }
  return true
}

function numbers(tokens: readonly string[]): string[] {
  return tokens.filter((token) => /^\p{N}+$/u.test(token)).sort()
}

function negations(tokens: readonly string[]): string[] {
  return tokens.filter((token) => negativeWords[token] === true)
}

function sharesSubjectToken(left: readonly string[], right: readonly string[]): boolean {
  return left.some(
    (token) =>
      !nonSubjectKeys[token] &&
      negativeWords[token] !== true &&
      !/^\p{N}+$/u.test(token) &&
      right.includes(token)
  )
}

function differsByOneTypo(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false
  const leftRemaining = [...left]
  const rightRemaining = [...right]
  for (let index = leftRemaining.length - 1; index >= 0; index--) {
    const matchIndex = rightRemaining.indexOf(leftRemaining[index])
    if (matchIndex !== -1) {
      leftRemaining.splice(index, 1)
      rightRemaining.splice(matchIndex, 1)
    }
  }
  return (
    leftRemaining.length === 1 &&
    rightRemaining.length === 1 &&
    [...leftRemaining[0]].length >= 4 &&
    [...rightRemaining[0]].length >= 4 &&
    damerauLevenshteinAtMostOne(leftRemaining[0], rightRemaining[0])
  )
}

function damerauLevenshteinAtMostOne(left: string, right: string): boolean {
  if (left === right) return false
  if (Math.abs(left.length - right.length) > 1) return false

  let leftIndex = 0
  let rightIndex = 0
  let edits = 0
  while (leftIndex < left.length && rightIndex < right.length) {
    if (left[leftIndex] === right[rightIndex]) {
      leftIndex++
      rightIndex++
      continue
    }

    if (++edits > 1) return false
    if (
      left.length === right.length &&
      leftIndex + 1 < left.length &&
      left[leftIndex] === right[rightIndex + 1] &&
      left[leftIndex + 1] === right[rightIndex]
    ) {
      leftIndex += 2
      rightIndex += 2
    } else if (left.length > right.length) {
      leftIndex++
    } else if (right.length > left.length) {
      rightIndex++
    } else {
      leftIndex++
      rightIndex++
    }
  }

  return edits + (leftIndex < left.length || rightIndex < right.length ? 1 : 0) === 1
}
