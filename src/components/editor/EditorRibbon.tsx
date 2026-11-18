import { useState } from 'react';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight,
  Bold, CheckSquare, Eraser, FilePlus2, Highlighter,
  IndentDecrease, IndentIncrease, Italic, Link2,
  List, ListOrdered, MessageSquarePlus, Minus, Palette, Plus, Printer,
  Redo2, Search, Strikethrough, Subscript, Superscript,
  Table, Underline, Undo2, Scissors,
} from 'lucide-react';
import { useStrings } from '../../i18n';

export interface ActiveFormatState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  subscript: boolean;
  superscript: boolean;
  blockTag: string;
  align: 'left' | 'center' | 'right' | 'justify';
  fontFamily: string;
  fontSizePt: number;
  lineSpacing: string;
  zoom: number;
}

export interface EditorRibbonProps {
  disabled?: boolean;
  canUndo: boolean;
  canRedo: boolean;
  findOpen: boolean;
  activeFormat: ActiveFormatState;
  onUndo: () => void;
  onRedo: () => void;
  onExecCommand: (cmd: string, value?: string) => void;
  onBlockTagChange: (tag: string) => void;
  onFontFamilyChange: (font: string) => void;
  onFontSizeChange: (pt: number) => void;
  onLineSpacingChange: (spacing: string) => void;
  onZoomChange: (zoom: number) => void;
  onInsertTable: () => void;
  onInsertClause: () => void;
  onInsertPageBreak?: () => void;
  onInsertChecklist: () => void;
  onInsertLink: () => void;
  onAddComment: () => void;
  onToggleFind: () => void;
  onPrint: () => void;
}

const FONT_SIZES = [10, 11, 12, 14, 16, 18, 24];

const TEXT_COLORS = [
  { label: 'Default Ink', value: '#0f172a' },
  { label: 'Slate', value: '#475569' },
  { label: 'Royal Blue', value: '#1d4ed8' },
  { label: 'Emerald', value: '#047857' },
  { label: 'Amber', value: '#b45309' },
  { label: 'Crimson', value: '#b91c1c' },
  { label: 'Purple', value: '#6d28d9' },
];

const HIGHLIGHT_COLORS = [
  { label: 'Yellow', value: 'rgba(250, 204, 21, 0.38)' },
  { label: 'Emerald', value: 'rgba(52, 211, 153, 0.34)' },
  { label: 'Sky', value: 'rgba(56, 189, 248, 0.34)' },
  { label: 'Rose', value: 'rgba(251, 113, 133, 0.32)' },
  { label: 'Lavender', value: 'rgba(192, 132, 252, 0.32)' },
  { label: 'None', value: 'transparent' },
];

export default function EditorRibbon({
  disabled = false,
  canUndo,
  canRedo,
  findOpen,
  activeFormat,
  onUndo,
  onRedo,
  onExecCommand,
  onBlockTagChange,
  onFontFamilyChange,
  onFontSizeChange,
  onLineSpacingChange,
  onZoomChange,
  onInsertTable,
  onInsertClause,
  onInsertPageBreak,
  onInsertChecklist,
  onInsertLink,
  onAddComment,
  onToggleFind,
  onPrint,
}: EditorRibbonProps) {
  const t = useStrings();
  const [openMenu, setOpenMenu] = useState<'color' | 'highlight' | null>(null);

  const stepFontSize = (delta: number) => {
    const idx = FONT_SIZES.indexOf(activeFormat.fontSizePt);
    if (idx === -1) {
      onFontSizeChange(12);
      return;
    }
    const nextIdx = Math.max(0, Math.min(FONT_SIZES.length - 1, idx + delta));
    onFontSizeChange(FONT_SIZES[nextIdx]);
  };

  return (
    <div className="ed-ribbon" role="toolbar" aria-label={t.edTitle}>
      {/* Group 1: History & Print */}
      <div className="ed-ribbon-group">
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edUndo}
          aria-label={t.edUndo}
          disabled={disabled || !canUndo}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onUndo}
        >
          <Undo2 size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edRedo}
          aria-label={t.edRedo}
          disabled={disabled || !canRedo}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onRedo}
        >
          <Redo2 size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edPrintDoc}
          aria-label={t.edPrintDoc}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onPrint}
        >
          <Printer size={15} aria-hidden="true" />
        </button>
      </div>

      <span className="ed-ribbon-sep" aria-hidden="true" />

      {/* Group 2: Block Styles & Font Family */}
      <div className="ed-ribbon-group">
        <select
          className="ed-select ed-select--style"
          aria-label={t.edStyleLabel}
          disabled={disabled}
          value={activeFormat.blockTag}
          onChange={(e) => onBlockTagChange(e.target.value)}
        >
          <option value="p">{t.edStyleNormal}</option>
          <option value="h1">{t.edStyleTitle}</option>
          <option value="h2">{t.edStyleHeading1}</option>
          <option value="h3">{t.edStyleHeading2}</option>
          <option value="blockquote">{t.edStyleQuote}</option>
        </select>

        <select
          className="ed-select ed-select--font"
          aria-label={t.edFontLabel}
          disabled={disabled}
          value={activeFormat.fontFamily}
          onChange={(e) => onFontFamilyChange(e.target.value)}
        >
          <option value="'Lintasarta Sans', sans-serif">Lintasarta Sans</option>
          <option value="'Lintasarta Sans Light', sans-serif">Lintasarta Sans Light</option>
          <option value="Inter, sans-serif">Inter</option>
          <option value="Outfit, sans-serif">Outfit</option>
          <option value="Georgia, serif">Georgia</option>
          <option value="'Times New Roman', Times, serif">Times New Roman</option>
          <option value="'Courier New', Courier, monospace">Courier New</option>
        </select>
      </div>

      <span className="ed-ribbon-sep" aria-hidden="true" />

      {/* Group 3: Font Size */}
      <div className="ed-ribbon-group">
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edFontSizeDec}
          aria-label={t.edFontSizeDec}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => stepFontSize(-1)}
        >
          <Minus size={14} aria-hidden="true" />
        </button>
        <select
          className="ed-select ed-select--size"
          aria-label={t.edFontSizeLabel}
          disabled={disabled}
          value={activeFormat.fontSizePt}
          onChange={(e) => onFontSizeChange(Number(e.target.value))}
        >
          {FONT_SIZES.map((pt) => (
            <option key={pt} value={pt}>{pt}pt</option>
          ))}
        </select>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edFontSizeInc}
          aria-label={t.edFontSizeInc}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => stepFontSize(1)}
        >
          <Plus size={14} aria-hidden="true" />
        </button>
      </div>

      <span className="ed-ribbon-sep" aria-hidden="true" />

      {/* Group 4: Inline Text Formatting & Colors */}
      <div className="ed-ribbon-group">
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edBold}
          aria-label={t.edBold}
          aria-pressed={activeFormat.bold}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('bold')}
        >
          <Bold size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edItalic}
          aria-label={t.edItalic}
          aria-pressed={activeFormat.italic}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('italic')}
        >
          <Italic size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edUnderline}
          aria-label={t.edUnderline}
          aria-pressed={activeFormat.underline}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('underline')}
        >
          <Underline size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edStrike}
          aria-label={t.edStrike}
          aria-pressed={activeFormat.strike}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('strikeThrough')}
        >
          <Strikethrough size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edSubscript}
          aria-label={t.edSubscript}
          aria-pressed={activeFormat.subscript}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('subscript')}
        >
          <Subscript size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edSuperscript}
          aria-label={t.edSuperscript}
          aria-pressed={activeFormat.superscript}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('superscript')}
        >
          <Superscript size={15} aria-hidden="true" />
        </button>

        {/* Text Color Picker */}
        <div className="ed-popover-anchor">
          <button
            type="button"
            className="ed-tool-btn"
            title={t.edTextColor}
            aria-label={t.edTextColor}
            aria-expanded={openMenu === 'color'}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setOpenMenu(openMenu === 'color' ? null : 'color')}
          >
            <Palette size={15} aria-hidden="true" />
          </button>
          {openMenu === 'color' && (
            <div className="ed-swatch-menu" role="menu">
              {TEXT_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className="ed-swatch-btn"
                  title={c.label}
                  aria-label={c.label}
                  style={{ backgroundColor: c.value }}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onExecCommand('foreColor', c.value);
                    setOpenMenu(null);
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Highlight Color Picker */}
        <div className="ed-popover-anchor">
          <button
            type="button"
            className="ed-tool-btn"
            title={t.edHighlightColor}
            aria-label={t.edHighlightColor}
            aria-expanded={openMenu === 'highlight'}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setOpenMenu(openMenu === 'highlight' ? null : 'highlight')}
          >
            <Highlighter size={15} aria-hidden="true" />
          </button>
          {openMenu === 'highlight' && (
            <div className="ed-swatch-menu" role="menu">
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  className="ed-swatch-btn"
                  title={c.label}
                  aria-label={c.label}
                  style={{ backgroundColor: c.value === 'transparent' ? 'var(--bg-element)' : c.value }}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onExecCommand('hiliteColor', c.value);
                    setOpenMenu(null);
                  }}
                />
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          className="ed-tool-btn"
          title={t.edClearFormat}
          aria-label={t.edClearFormat}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('removeFormat')}
        >
          <Eraser size={15} aria-hidden="true" />
        </button>
      </div>

      <span className="ed-ribbon-sep" aria-hidden="true" />

      {/* Group 5: Alignment & Line Spacing */}
      <div className="ed-ribbon-group">
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edAlignLeft}
          aria-label={t.edAlignLeft}
          aria-pressed={activeFormat.align === 'left'}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('justifyLeft')}
        >
          <AlignLeft size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edAlignCenter}
          aria-label={t.edAlignCenter}
          aria-pressed={activeFormat.align === 'center'}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('justifyCenter')}
        >
          <AlignCenter size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edAlignRight}
          aria-label={t.edAlignRight}
          aria-pressed={activeFormat.align === 'right'}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('justifyRight')}
        >
          <AlignRight size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edAlignJustify}
          aria-label={t.edAlignJustify}
          aria-pressed={activeFormat.align === 'justify'}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('justifyFull')}
        >
          <AlignJustify size={15} aria-hidden="true" />
        </button>

        <select
          className="ed-select ed-select--spacing"
          aria-label={t.edLineSpacing}
          title={t.edLineSpacing}
          disabled={disabled}
          value={activeFormat.lineSpacing}
          onChange={(e) => onLineSpacingChange(e.target.value)}
        >
          <option value="1.15">1.15×</option>
          <option value="1.5">1.5×</option>
          <option value="1.7">1.7×</option>
          <option value="2.0">2.0×</option>
        </select>
      </div>

      <span className="ed-ribbon-sep" aria-hidden="true" />

      {/* Group 6: Lists & Indentation */}
      <div className="ed-ribbon-group">
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edBulletList}
          aria-label={t.edBulletList}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('insertUnorderedList')}
        >
          <List size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edNumberList}
          aria-label={t.edNumberList}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('insertOrderedList')}
        >
          <ListOrdered size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edChecklist}
          aria-label={t.edChecklist}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onInsertChecklist}
        >
          <CheckSquare size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edOutdent}
          aria-label={t.edOutdent}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('outdent')}
        >
          <IndentDecrease size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edIndent}
          aria-label={t.edIndent}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('indent')}
        >
          <IndentIncrease size={15} aria-hidden="true" />
        </button>
      </div>

      <span className="ed-ribbon-sep" aria-hidden="true" />

      {/* Group 7: Rich Inserts (Table, Legal Clause, Link, Divider) */}
      <div className="ed-ribbon-group">
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edInsertTable}
          aria-label={t.edInsertTable}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onInsertTable}
        >
          <Table size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edInsertClause}
          aria-label={t.edInsertClause}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onInsertClause}
        >
          <FilePlus2 size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edInsertLink}
          aria-label={t.edInsertLink}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onInsertLink}
        >
          <Link2 size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edInsertDivider}
          aria-label={t.edInsertDivider}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecCommand('insertHorizontalRule')}
        >
          <Minus size={15} aria-hidden="true" />
        </button>
        {onInsertPageBreak && (
          <button
            type="button"
            className="ed-tool-btn"
            title={t.edInsertPageBreak}
            aria-label={t.edInsertPageBreak}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onInsertPageBreak}
          >
            <Scissors size={15} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edAddComment}
          aria-label={t.edAddComment}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onAddComment}
        >
          <MessageSquarePlus size={15} aria-hidden="true" />
        </button>
      </div>

      <span className="ed-ribbon-sep" aria-hidden="true" />

      {/* Group 8: Find & Zoom */}
      <div className="ed-ribbon-group">
        <button
          type="button"
          className="ed-tool-btn"
          title={t.edFindReplace}
          aria-label={t.edFindReplace}
          aria-pressed={findOpen}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onToggleFind}
        >
          <Search size={15} aria-hidden="true" />
        </button>
        <select
          className="ed-select ed-select--zoom"
          aria-label={t.edZoomLabel}
          title={t.edZoomLabel}
          value={activeFormat.zoom}
          onChange={(e) => onZoomChange(Number(e.target.value))}
        >
          {[50, 75, 90, 100, 115, 125, 150, 175, 200]
            .concat([activeFormat.zoom])
            .filter((v, i, arr) => arr.indexOf(v) === i)
            .sort((a, b) => a - b)
            .map((z) => (
              <option key={z} value={z}>
                {z}%
              </option>
            ))}
        </select>
      </div>
    </div>
  );
}

