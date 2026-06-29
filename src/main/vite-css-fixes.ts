export function fixInvalidCssCalcSpacing(value: string): string {
  return value.replaceAll("calc(100%-", "calc(100% - ");
}

