import React from 'react';

interface CategoryChipsProps {
  categories: string[];
  activeCategory: string;
  onSelectCategory: (cat: string) => void;
}

export const CategoryChips: React.FC<CategoryChipsProps> = ({
  categories,
  activeCategory,
  onSelectCategory
}) => {
  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
      {categories.map((cat) => {
        const isActive = activeCategory === cat;
        return (
          <button
            key={cat}
            onClick={() => onSelectCategory(cat)}
            className={`whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all duration-150 cursor-pointer ${
              isActive
                ? 'bg-vibe-indigo text-white border-vibe-indigo shadow-sm'
                : 'bg-white text-vibe-textSecondary border-vibe-hairline hover:border-gray-300 hover:text-vibe-textPrimary hover:bg-vibe-muted'
            }`}
          >
            {cat}
          </button>
        );
      })}
    </div>
  );
};
