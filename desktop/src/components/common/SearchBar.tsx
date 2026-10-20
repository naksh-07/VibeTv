import React from 'react';
import { Search, X } from 'lucide-react';

interface SearchBarProps {
  value: string;
  onChange: (val: string) => void;
  totalChannels: number;
}

export const SearchBar: React.FC<SearchBarProps> = ({ value, onChange, totalChannels }) => {
  return (
    <div className="relative w-full">
      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-vibe-textTertiary">
        <Search className="w-4 h-4" />
      </div>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={`Search ${totalChannels} channels, genres, shows...`}
        className="w-full pl-10 pr-10 py-2.5 bg-white text-sm text-vibe-textPrimary placeholder-vibe-textTertiary border border-vibe-hairline focus:border-vibe-indigo rounded-xl outline-none shadow-sm transition-all duration-150"
      />
      {value && (
        <button
          onClick={() => onChange('')}
          className="absolute inset-y-0 right-0 pr-3 flex items-center text-vibe-textTertiary hover:text-vibe-textPrimary transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
