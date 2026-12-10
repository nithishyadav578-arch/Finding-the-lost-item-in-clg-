import { useState } from 'react';
import {
  BookOpen,
  Briefcase,
  CreditCard,
  CupSoda,
  KeyRound,
  Package,
  Smartphone,
  Watch,
} from 'lucide-react';
import type { ItemCategory } from '../types/detective';

interface ItemImageProps {
  src?: string;
  alt: string;
  category: ItemCategory;
  className?: string;
}

function getCategoryIcon(category: ItemCategory) {
  switch (category) {
    case 'Electronics':
      return Smartphone;
    case 'Wallets & IDs':
      return CreditCard;
    case 'Keys & Lanyards':
      return KeyRound;
    case 'Bags & Sleeves':
      return Briefcase;
    case 'Bottles & Gear':
      return CupSoda;
    case 'Books & Notes':
      return BookOpen;
    case 'Accessories':
      return Watch;
    default:
      return Package;
  }
}

export function ItemImage({ src, alt, category, className = 'aspect-[4/3]' }: ItemImageProps) {
  const [failed, setFailed] = useState(false);
  const Icon = getCategoryIcon(category);

  if (!src || failed) {
    return (
      <div
        className={`w-full bg-slate-100 border border-slate-200/80 flex flex-col items-center justify-center text-slate-500 px-4 text-center ${className}`}
      >
        <Icon className="w-7 h-7 text-slate-400 mb-2 stroke-[1.6]" />
        <span className="text-xs font-medium text-slate-600 line-clamp-1">{category}</span>
        <span className="text-[11px] text-slate-400 mt-0.5">No photo attached</span>
      </div>
    );
  }

  return (
    <div className={`w-full overflow-hidden bg-slate-100 ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
}
