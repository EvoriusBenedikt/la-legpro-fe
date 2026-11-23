import api from '../services/api';
import type { OnboardingState } from './types';

export const DEFAULT_ONBOARDING_STATE: OnboardingState = {
  disabled: false,
  tours: {},
};

export async function getOnboarding(): Promise<OnboardingState> {
  const res = await api.get<{ onboarding_state?: Partial<OnboardingState> }>(
    '/api/auth/onboarding',
  );
  const raw = res.data?.onboarding_state;
  return {
    disabled: Boolean(raw?.disabled),
    tours:
      raw?.tours && typeof raw.tours === 'object' && !Array.isArray(raw.tours)
        ? raw.tours
        : {},
  };
}

export async function putOnboarding(state: OnboardingState): Promise<OnboardingState> {
  const res = await api.put<{ onboarding_state?: OnboardingState }>(
    '/api/auth/onboarding',
    state,
  );
  return res.data?.onboarding_state ?? state;
}
