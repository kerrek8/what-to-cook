const dismissThreshold = 80

export function shouldDismissBottomSheet(downwardDistance: number): boolean {
  return downwardDistance > dismissThreshold
}
