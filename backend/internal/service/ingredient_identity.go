package service

import (
	"slices"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"
)

type ingredientCandidate struct {
	id       string
	name     string
	key      []string
	inStock  bool
	excluded bool
}

var nonSubjectIngredientKeys = map[string]struct{}{
	"а": {}, "без": {}, "бы": {}, "в": {}, "для": {}, "до": {}, "и": {}, "из": {},
	"или": {}, "к": {}, "как": {}, "на": {}, "над": {}, "не": {}, "ни": {}, "но": {},
	"о": {}, "об": {}, "от": {}, "по": {}, "под": {}, "при": {}, "с": {}, "у": {},
	"через": {}, "что": {},
}

var negativeIngredientKeys = map[string]struct{}{
	"без": {}, "не": {}, "ни": {}, "нет": {},
}

func ingredientKeyString(key []string) string {
	return strings.Join(key, "\x1f")
}

func ingredientKeyFromString(key string) []string {
	if key == "" {
		return nil
	}
	return strings.Split(key, "\x1f")
}

func sameIngredientKey(left, right []string) bool {
	return len(left) > 0 && slices.Equal(left, right)
}

func findPossibleIngredientCandidate(
	recipeName string,
	recipeKey []string,
	candidates []ingredientCandidate,
) *ingredientCandidate {
	if len(recipeKey) == 0 {
		return nil
	}

	type rankedCandidate struct {
		candidate   ingredientCandidate
		rank        int
		differences int
	}
	matches := make([]rankedCandidate, 0)
	for _, candidate := range candidates {
		if !candidate.inStock || candidate.excluded || sameIngredientKey(recipeKey, candidate.key) {
			continue
		}

		inclusion := strictIngredientKeySubset(recipeKey, candidate.key) ||
			strictIngredientKeySubset(candidate.key, recipeKey)
		if inclusion &&
			slices.Equal(ingredientNumbers(recipeKey), ingredientNumbers(candidate.key)) &&
			slices.Equal(ingredientNegations(recipeKey), ingredientNegations(candidate.key)) &&
			sharesIngredientSubject(recipeKey, candidate.key) {
			matches = append(matches, rankedCandidate{
				candidate:   candidate,
				rank:        0,
				differences: absoluteDifference(len(recipeKey), len(candidate.key)),
			})
			continue
		}

		if slices.Equal(ingredientNumbers(recipeKey), ingredientNumbers(candidate.key)) &&
			slices.Equal(ingredientNegations(recipeKey), ingredientNegations(candidate.key)) &&
			ingredientNamesDifferByOneTypo(recipeName, candidate.name) {
			matches = append(matches, rankedCandidate{candidate: candidate, rank: 1, differences: 1})
		}
	}

	sort.Slice(matches, func(i, j int) bool {
		if matches[i].rank != matches[j].rank {
			return matches[i].rank < matches[j].rank
		}
		if matches[i].differences != matches[j].differences {
			return matches[i].differences < matches[j].differences
		}
		if matches[i].candidate.name != matches[j].candidate.name {
			return matches[i].candidate.name < matches[j].candidate.name
		}
		return matches[i].candidate.id < matches[j].candidate.id
	})
	if len(matches) == 0 {
		return nil
	}
	best := matches[0].candidate
	return &best
}

func strictIngredientKeySubset(smaller, larger []string) bool {
	if len(smaller) == 0 || len(smaller) >= len(larger) {
		return false
	}
	largerIndex := 0
	for _, token := range smaller {
		for largerIndex < len(larger) && larger[largerIndex] < token {
			largerIndex++
		}
		if largerIndex == len(larger) || larger[largerIndex] != token {
			return false
		}
		largerIndex++
	}
	return true
}

func ingredientNumbers(key []string) []string {
	numbers := make([]string, 0)
	for _, token := range key {
		if isIngredientNumber(token) {
			numbers = append(numbers, token)
		}
	}
	return numbers
}

func ingredientNegations(key []string) []string {
	negations := make([]string, 0)
	for _, token := range key {
		if _, ok := negativeIngredientKeys[token]; ok {
			negations = append(negations, token)
		}
	}
	return negations
}

func sharesIngredientSubject(left, right []string) bool {
	rightSet := make(map[string]struct{}, len(right))
	for _, token := range right {
		rightSet[token] = struct{}{}
	}
	for _, token := range left {
		if _, functional := nonSubjectIngredientKeys[token]; functional {
			continue
		}
		if isIngredientNumber(token) {
			continue
		}
		if _, found := rightSet[token]; found {
			return true
		}
	}
	return false
}

func isIngredientNumber(token string) bool {
	if token == "" {
		return false
	}
	for _, char := range token {
		if !unicode.IsNumber(char) {
			return false
		}
	}
	return true
}

func ingredientNamesDifferByOneTypo(left, right string) bool {
	leftWords := rawIngredientWords(left)
	rightWords := rawIngredientWords(right)
	if len(leftWords) == 0 || len(leftWords) != len(rightWords) {
		return false
	}

	matched := make([]bool, len(rightWords))
	leftDifference := ""
	for _, leftWord := range leftWords {
		match := -1
		for i, rightWord := range rightWords {
			if !matched[i] && leftWord == rightWord {
				match = i
				break
			}
		}
		if match >= 0 {
			matched[match] = true
			continue
		}
		if leftDifference != "" {
			return false
		}
		leftDifference = leftWord
	}

	rightDifference := ""
	for i, rightWord := range rightWords {
		if !matched[i] {
			if rightDifference != "" {
				return false
			}
			rightDifference = rightWord
		}
	}

	if leftDifference == "" || rightDifference == "" ||
		utf8.RuneCountInString(leftDifference) < 4 ||
		utf8.RuneCountInString(rightDifference) < 4 {
		return false
	}
	if _, ok := negativeIngredientKeys[leftDifference]; ok {
		return false
	}
	if _, ok := negativeIngredientKeys[rightDifference]; ok {
		return false
	}
	if isIngredientNumber(leftDifference) || isIngredientNumber(rightDifference) {
		return false
	}
	return damerauIngredientDistanceAtMostOne(leftDifference, rightDifference)
}

func rawIngredientWords(name string) []string {
	name = strings.ReplaceAll(strings.ToLower(name), "ё", "е")
	return strings.FieldsFunc(name, func(char rune) bool {
		return !unicode.IsLetter(char) && !unicode.IsNumber(char)
	})
}

func damerauIngredientDistanceAtMostOne(left, right string) bool {
	leftRunes := []rune(left)
	rightRunes := []rune(right)
	if len(leftRunes) == 0 || len(rightRunes) == 0 || absoluteDifference(len(leftRunes), len(rightRunes)) > 1 {
		return false
	}

	leftIndex, rightIndex, edits := 0, 0, 0
	for leftIndex < len(leftRunes) && rightIndex < len(rightRunes) {
		if leftRunes[leftIndex] == rightRunes[rightIndex] {
			leftIndex++
			rightIndex++
			continue
		}
		edits++
		if edits > 1 {
			return false
		}
		if len(leftRunes) == len(rightRunes) &&
			leftIndex+1 < len(leftRunes) &&
			rightIndex+1 < len(rightRunes) &&
			leftRunes[leftIndex] == rightRunes[rightIndex+1] &&
			leftRunes[leftIndex+1] == rightRunes[rightIndex] {
			leftIndex += 2
			rightIndex += 2
		} else if len(leftRunes) > len(rightRunes) {
			leftIndex++
		} else if len(rightRunes) > len(leftRunes) {
			rightIndex++
		} else {
			leftIndex++
			rightIndex++
		}
	}
	if leftIndex < len(leftRunes) || rightIndex < len(rightRunes) {
		edits++
	}
	return edits == 1
}

func absoluteDifference(left, right int) int {
	if left < right {
		return right - left
	}
	return left - right
}
