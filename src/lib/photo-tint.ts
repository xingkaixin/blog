export function photoTint(image: HTMLImageElement): string | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 42;
  const context = canvas.getContext("2d");
  if (!context) {
    return undefined;
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);

  // 整张求平均容易偏灰。按色相分成 12 组，降低阴影和低彩度区域的权重。
  const hues = Array.from({ length: 12 }, () => ({ r: 0, g: 0, b: 0, weight: 0 }));
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const max = Math.max(r, g, b);
    const chroma = max - Math.min(r, g, b);
    if (chroma < 14 || max < 45) {
      continue;
    }
    const hue =
      max === r ? (g - b) / chroma : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
    const group = hues[(Math.round(hue * 2) + 12) % 12];
    const weight = chroma ** 1.6;
    group.r += r * weight;
    group.g += g * weight;
    group.b += b * weight;
    group.weight += weight;
  }
  const { r, g, b, weight } = hues.reduce((a, b) => (a.weight >= b.weight ? a : b));
  if (!weight) {
    return undefined;
  }
  return `rgb(${Math.round(r / weight)} ${Math.round(g / weight)} ${Math.round(b / weight)})`;
}
