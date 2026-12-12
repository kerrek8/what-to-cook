import { describe, expect, it } from 'vitest'
import { shouldDismissBottomSheet } from '@/utils/bottomSheetGesture'

describe('bottom sheet swipe dismissal', () => {
  it('dismisses only after a downward drag exceeds the threshold', () => {
    expect(shouldDismissBottomSheet(80)).toBe(false)
    expect(shouldDismissBottomSheet(81)).toBe(true)
    expect(shouldDismissBottomSheet(-81)).toBe(false)
  })
})
