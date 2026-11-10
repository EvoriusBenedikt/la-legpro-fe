import { useState, useMemo, useCallback } from 'react';
import { Search, Check, X } from 'lucide-react';
import { WorkspaceIcon, CURATED_WORKSPACE_ICONS, type CuratedWorkspaceIcon } from './WorkspaceIcon';
import { useStrings } from '../i18n';
import './WorkspaceIconPicker.css';

export interface WorkspaceIconPickerProps {
  value: string;
  onChange: (iconName: string) => void;
  disabled?: boolean;
  className?: string;
}

type CategoryTab = 'All' | 'Contracts' | 'Documents' | 'Corporate' | 'Finance' | 'Infrastructure';

const CATEGORIES: readonly CategoryTab[] = [
  'All',
  'Contracts',
  'Documents',
  'Corporate',
  'Finance',
  'Infrastructure',
] as const;

export function WorkspaceIconPicker({
  value,
  onChange,
  disabled = false,
  className = '',
}: WorkspaceIconPickerProps) {
  const t = useStrings();
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<CategoryTab>('All');
  const [hoveredIcon, setHoveredIcon] = useState<CuratedWorkspaceIcon | null>(null);

  const normalizedValue = (value || 'folder').trim().toLowerCase();

  const categoryLabels: Record<CategoryTab, string> = useMemo(
    () => ({
      All: t.wsIconCategoryAll,
      Contracts: t.wsIconCategoryContracts,
      Documents: t.wsIconCategoryDocuments,
      Corporate: t.wsIconCategoryCorporate,
      Finance: t.wsIconCategoryFinance,
      Infrastructure: t.wsIconCategoryInfrastructure,
    }),
    [t]
  );

  const filteredIcons = useMemo(() => {
    const query = search.trim().toLowerCase();
    return CURATED_WORKSPACE_ICONS.filter((item) => {
      const matchesCategory = activeTab === 'All' || item.category === activeTab;
      if (!query) {
        return matchesCategory;
      }
      const matchesSearch =
        item.name.toLowerCase().includes(query) ||
        item.label.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [search, activeTab]);

  const currentSelectedIcon = useMemo(() => {
    return (
      CURATED_WORKSPACE_ICONS.find((item) => item.name === normalizedValue) ?? {
        name: normalizedValue,
        label: normalizedValue,
        category: 'Documents' as const,
      }
    );
  }, [normalizedValue]);

  const activeDisplayItem = hoveredIcon || currentSelectedIcon;

  const handleSelect = useCallback(
    (iconName: string) => {
      if (disabled) return;
      onChange(iconName);
    },
    [disabled, onChange]
  );

  return (
    <div
      className={`ws-icon-picker ${disabled ? 'disabled' : ''} ${className}`.trim()}
      role="region"
      aria-label={t.wsIconPickerTitle}
    >
      {/* Search Bar */}
      <div className="ws-icon-picker-search-bar">
        <Search size={14} className="ws-icon-picker-search-icon" aria-hidden="true" />
        <input
          type="text"
          className="ws-icon-picker-search-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
          placeholder={t.wsIconPickerSearch}
          disabled={disabled}
          aria-label={t.wsIconPickerSearch}
        />
        {search && (
          <button
            type="button"
            className="ws-icon-picker-search-clear"
            onClick={() => setSearch('')}
            aria-label={t.cmSearchClear}
            disabled={disabled}
          >
            <X size={12} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Category Tabs */}
      <div className="ws-icon-picker-tabs" role="tablist" aria-label="Icon categories">
        {CATEGORIES.map((cat) => {
          const isActive = activeTab === cat;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`ws-icon-picker-tab ${isActive ? 'active' : ''}`}
              onClick={() => setActiveTab(cat)}
              disabled={disabled}
            >
              {categoryLabels[cat]}
            </button>
          );
        })}
      </div>

      {/* Grid container with listbox role */}
      <div className="ws-icon-picker-scroll">
        {filteredIcons.length === 0 ? (
          <div className="ws-icon-picker-empty" role="status">
            {t.wsIconPickerNoResults}
          </div>
        ) : (
          <div
            className="ws-icon-picker-grid"
            role="listbox"
            aria-label={t.wsIconLabel}
          >
            {filteredIcons.map((item) => {
              const isSelected = item.name === normalizedValue;
              return (
                <button
                  key={item.name}
                  type="button"
                  role="option"
                  id={`ws-icon-opt-${item.name}`}
                  aria-selected={isSelected}
                  aria-label={item.label}
                  title={item.label}
                  disabled={disabled}
                  className={`ws-icon-option ${isSelected ? 'selected' : ''}`}
                  onClick={() => handleSelect(item.name)}
                  onMouseEnter={() => setHoveredIcon(item)}
                  onMouseLeave={() => setHoveredIcon(null)}
                  onFocus={() => setHoveredIcon(item)}
                  onBlur={() => setHoveredIcon(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelect(item.name);
                    }
                  }}
                >
                  <WorkspaceIcon name={item.name} size={18} />
                  {isSelected && (
                    <span className="ws-icon-selected-badge" aria-hidden="true">
                      <Check size={9} strokeWidth={3} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Active / Hovered Icon Info Footer */}
      <div className="ws-icon-picker-footer" aria-live="polite">
        <WorkspaceIcon name={activeDisplayItem.name} size={16} className="ws-icon-footer-glyph" />
        <span className="ws-icon-footer-text" title={activeDisplayItem.label}>
          {activeDisplayItem.label}
        </span>
      </div>
    </div>
  );
}

export default WorkspaceIconPicker;
