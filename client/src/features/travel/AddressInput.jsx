import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';

const geocodeAddress = async (query) => {
  if (!query || query.length < 3) return [];
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5`,
      { headers: { 'Accept-Language': 'en' } }
    );
    const data = await response.json();
    return data.map((item) => ({
      label: item.display_name,
      lat: parseFloat(item.lat),
      lng: parseFloat(item.lon)
    }));
  } catch {
    return [];
  }
};

export default function AddressInput({ label, value, onChange, placeholder, icon: Icon, action, allowManualAddress = false, clearSelectionOnEdit = false }) {
  const inputId = useId();
  const externalLabel = value?.label || '';
  const [edit, setEdit] = useState(null);
  const query = edit?.externalLabel === externalLabel ? edit.query : externalLabel;
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const debounceRef = useRef(null);
  const searchVersion = useRef(0);
  const blurTimer = useRef(null);

  useEffect(() => () => {
    clearTimeout(blurTimer.current);
    clearTimeout(debounceRef.current);
    searchVersion.current += 1;
  }, []);

  const handleSearch = useCallback((searchQuery) => {
    const requestVersion = ++searchVersion.current;
    clearTimeout(debounceRef.current);
    setSuggestions([]);
    if (searchQuery.length < 3) return;

    debounceRef.current = setTimeout(async () => {
      const results = await geocodeAddress(searchQuery);
      if (searchVersion.current !== requestVersion) return;
      setSuggestions(results);
      setShowSuggestions(true);
    }, 400);
  }, []);

  const handleSelect = (suggestion) => {
    searchVersion.current += 1;
    onChange(suggestion);
    setEdit(null);
    setShowSuggestions(false);
    setSuggestions([]);
  };

  return (
    <div className="relative">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor={inputId} className="flex items-center gap-2 text-sm font-semibold text-gray-700">
          {Icon && <Icon size={16} className="text-brand-primary" />}
          {label}
        </label>
        {action}
      </div>
      <input
        id={inputId}
        type="text"
        value={query}
        required={allowManualAddress}
        onChange={(event) => {
          const address = event.target.value;
          setEdit({
            query: address,
            externalLabel: allowManualAddress ? address : clearSelectionOnEdit ? '' : externalLabel
          });
          if (allowManualAddress) onChange({ label: address });
          else if (clearSelectionOnEdit) onChange(null);
          handleSearch(address);
        }}
        onFocus={() => {
          clearTimeout(blurTimer.current);
          if (suggestions.length > 0) setShowSuggestions(true);
        }}
        onBlur={() => {
          searchVersion.current += 1;
          blurTimer.current = setTimeout(() => setShowSuggestions(false), 200);
        }}
        placeholder={placeholder}
        className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
      />
      {showSuggestions && suggestions.length > 0 && (
        <div className="absolute z-[1000] mt-1 max-h-48 w-full overflow-auto rounded-xl border border-gray-200 bg-white shadow-lg">
          {suggestions.map((suggestion, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSelect(suggestion)}
              className="flex w-full items-start gap-2 px-4 py-2.5 text-left text-sm text-gray-700 hover:bg-gray-50"
            >
              <MapPin size={14} className="mt-0.5 shrink-0 text-gray-400" />
              <span className="line-clamp-2">{suggestion.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
