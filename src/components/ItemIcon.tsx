import { useState } from "react";
import { ITEM_CONFIG } from "../config/items";
import type { ItemType } from "../engine/types";

interface ItemIconProps {
  type: ItemType;
  /** Tailwind size classes for image mode (e.g. 'h-5 w-5') */
  imgClassName?: string;
  /** Tailwind text size classes for emoji fallback (e.g. 'text-lg') */
  emojiClassName?: string;
}

export function ItemIcon({
  type,
  imgClassName = "h-5 w-5",
  emojiClassName = "text-lg",
}: ItemIconProps) {
  const config = ITEM_CONFIG[type];
  const [imgFailed, setImgFailed] = useState(false);

  if (config.imageSrc && !imgFailed) {
    return (
      <img
        src={config.imageSrc}
        alt={config.label}
        onError={() => setImgFailed(true)}
        className={`${imgClassName} object-contain`}
      />
    );
  }

  return <span className={emojiClassName}>{config.emoji}</span>;
}
