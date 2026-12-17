export default function EmojiIcon({ emoji, size = 20, label = '', className = '' }) {
  const asset = emoji?.codePointAt(0)?.toString(16);
  if (!asset) return null;

  return (
    <img
      src={`${import.meta.env.BASE_URL}images/emoji-3d/${asset}.png`}
      width={size}
      height={size}
      alt={label}
      draggable={false}
      className={`inline-block shrink-0 select-none object-contain align-middle ${className}`}
    />
  );
}
