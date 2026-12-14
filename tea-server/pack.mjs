// Shared by the browser picker and the Docker bridge. Only these bundled files can be sent by name.
export const pack = [
  ["kirino-cheer", "桐乃加油", 123],
  ["kirino-pout", "气鼓鼓", 89],
  ["kirino-glasses", "认真听讲", 131],
  ["kirino-lying", "躺平啦", 166],
  ["kirino-maid", "来杯茶", 128],
  ["kirino-sit", "等你哦", 122],
  ["kuroneko-dress", "黑猫登场", 153],
  ["kuroneko-maid", "欢迎回来", 130],
  ["pink-neko", "喵喵", 215],
].map(([id, name, w]) => ({
  id,
  name,
  w,
  h: 192,
  src: `/images/home-stickers/${id}.webp`,
}));
export const markup = (sticker) => `:${sticker.name}:`;
