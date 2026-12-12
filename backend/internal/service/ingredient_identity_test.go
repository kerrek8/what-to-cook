package service

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSameIngredientKeyRequiresEveryStemAndDuplicate(t *testing.T) {
	assert.True(t, sameIngredientKey([]string{"курин", "яйц"}, []string{"курин", "яйц"}))
	assert.False(t, sameIngredientKey([]string{"курин", "яйц"}, []string{"яйц"}))
	assert.False(t, sameIngredientKey([]string{"помидор", "помидор"}, []string{"помидор"}))
	assert.False(t, sameIngredientKey(nil, nil))
}

func TestFindPossibleIngredientCandidateRanksAndFilters(t *testing.T) {
	candidate := findPossibleIngredientCandidate("яйца", []string{"яйц"}, []ingredientCandidate{
		{id: "1", name: "яййа", key: []string{"яйй"}, inStock: true},
		{id: "2", name: "яйцо куриное", key: []string{"курин", "яйц"}, inStock: true},
		{id: "3", name: "яйца", key: []string{"яйц"}, inStock: true},
		{id: "4", name: "яйца куриные", key: []string{"курин", "яйц"}, inStock: false},
		{id: "5", name: "яйцо куриное", key: []string{"курин", "яйц"}, inStock: true, excluded: true},
	})
	require.NotNil(t, candidate)
	assert.Equal(t, "2", candidate.id)
}

func TestPossibleIngredientMatchingRejectsConflictingNumbersAndFunctionalOnlyOverlap(t *testing.T) {
	assert.Nil(t, findPossibleIngredientCandidate("яйцо 2", []string{"2", "яйц"}, []ingredientCandidate{
		{id: "1", name: "яйцо 3", key: []string{"3", "яйц"}, inStock: true},
	}))
	assert.Nil(t, findPossibleIngredientCandidate("с мясом", []string{"мяс", "с"}, []ingredientCandidate{
		{id: "1", name: "с рыбой", key: []string{"рыб", "с"}, inStock: true},
	}))
	assert.Nil(t, findPossibleIngredientCandidate("сельдь без масла", []string{"без", "масл", "сельд"}, []ingredientCandidate{
		{id: "1", name: "сельдь с маслом", key: []string{"масл", "с", "сельд"}, inStock: true},
	}))
}

func TestIngredientTypoMatchAllowsOneDamerauEdit(t *testing.T) {
	assert.True(t, ingredientNamesDifferByOneTypo("яййа", "яйца"))
	assert.True(t, ingredientNamesDifferByOneTypo("молоко", "молкоо"))
	assert.False(t, ingredientNamesDifferByOneTypo("яйца", "яйца"))
	assert.False(t, ingredientNamesDifferByOneTypo("сыр", "сур"))
	assert.False(t, ingredientNamesDifferByOneTypo("молоко 2", "молоко 3"))
}

func TestPossibleIngredientTieBreaksByStableId(t *testing.T) {
	candidate := findPossibleIngredientCandidate("сельдь", []string{"сельд"}, []ingredientCandidate{
		{id: "9", name: "сельдь в масле", key: []string{"в", "масл", "сельд"}, inStock: true},
		{id: "4", name: "сельдь в масле", key: []string{"в", "масл", "сельд"}, inStock: true},
	})
	require.NotNil(t, candidate)
	assert.Equal(t, "4", candidate.id)
}
