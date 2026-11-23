import type { StringKey } from '../i18n';

export type TourKind = 'info' | 'action';
export type TourPlacement = 'top' | 'bottom' | 'left' | 'right';

export interface TourStep {
  /** Value of the target element's `data-tour` attribute; omit for a centered card. */
  target?: string;
  titleKey: StringKey;
  bodyKey: StringKey;
  kind: TourKind;
  placement?: TourPlacement;
  prepare?: 'openSidebar';
  /** Optional i18n key whose localized string fills `{label}` in `bodyKey`. */
  labelParamKey?: StringKey;
}

export interface TourContextInput {
  role: string;
}

export interface TourDef {
  id: string;
  version: number;
  steps: TourStep[] | ((ctx: TourContextInput) => TourStep[]);
}

export type TourStatus = 'completed' | 'skipped';

export interface TourRecord {
  status: TourStatus;
  version: number;
  at?: string;
}

export interface OnboardingState {
  disabled: boolean;
  tours: Record<string, TourRecord>;
}
