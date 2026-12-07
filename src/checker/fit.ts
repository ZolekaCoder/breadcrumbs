// Keep the photo within the model's high-resolution image limits so the pixel
// coordinates it returns refer to exactly the image we sent.
const MAX_EDGE = 2576;
const MAX_TOKENS = 4784;
const tokens = (w: number, h: number) => Math.ceil(w / 28) * Math.ceil(h / 28);

export function fitForModel(width: number, height: number) {
  let scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  let w = Math.round(width * scale);
  let h = Math.round(height * scale);
  while (tokens(w, h) > MAX_TOKENS) {
    scale *= 0.97;
    w = Math.round(width * scale);
    h = Math.round(height * scale);
  }
  return { w, h };
}
