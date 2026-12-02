import React, {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Check, Circle } from 'lucide-react';
import './FloatingTextInput.css';

export interface ValidationResult {
  valid: boolean;
  message?: string;
}

export interface PasswordRuleItem {
  label: string;
  met: boolean;
}

export interface FloatingTextInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  type?: 'text' | 'email' | 'password';
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  validate?: (value: string) => ValidationResult | null;
  externalError?: boolean;
  externalErrorText?: string;
  submitAttempt?: number;
  helperText?: string;
  passwordRules?: PasswordRuleItem[];
  showStrengthBar?: boolean;
  showPasswordLabel?: string;
  hidePasswordLabel?: string;
}

const SCRAMBLE_GLYPHS = '!@#$%^&*0123456789ABCDEF';
const SCRAMBLE_DURATION_MS = 240;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.getAttribute('data-reduce-motion') === 'true') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const FloatingTextInput = forwardRef<HTMLInputElement, FloatingTextInputProps>(
  function FloatingTextInput(
    {
      label,
      type = 'text',
      value,
      onChange,
      onBlur,
      onFocus,
      validate,
      externalError = false,
      externalErrorText,
      submitAttempt = 0,
      helperText,
      passwordRules,
      showStrengthBar = false,
      showPasswordLabel = 'Show password',
      hidePasswordLabel = 'Hide password',
      className = '',
      id: idProp,
      'aria-describedby': ariaDescribedBy,
      ...rest
    },
    forwardedRef,
  ) {
    const generatedId = useId();
    const inputId = idProp || `fti-${generatedId}`;
    const msgId = `${inputId}-msg`;

    const innerRef = useRef<HTMLInputElement | null>(null);
    useImperativeHandle(forwardedRef, () => innerRef.current as HTMLInputElement);

    const [focused, setFocused] = useState(false);
    const [autofilled, setAutofilled] = useState(false);
    const [interacted, setInteracted] = useState(false);
    const [validationState, setValidationState] = useState<'idle' | 'valid' | 'invalid'>('idle');
    const [validationMsg, setValidationMsg] = useState<string | undefined>(undefined);
    const [shaking, setShaking] = useState(false);

    // Password reveal & character-scramble overlay state
    const isPasswordField = type === 'password';
    const [isRevealed, setIsRevealed] = useState(false);
    const [scrambleText, setScrambleText] = useState<string | null>(null);
    const scrambleRafRef = useRef<number | null>(null);
    const shakeTimerRef = useRef<number | null>(null);
    const debounceRef = useRef<number | null>(null);
    const prevSubmitRef = useRef(submitAttempt);

    const cancelScramble = useCallback(() => {
      if (scrambleRafRef.current !== null) {
        cancelAnimationFrame(scrambleRafRef.current);
        scrambleRafRef.current = null;
      }
      setScrambleText(null);
    }, []);

    const triggerShake = useCallback(() => {
      if (prefersReducedMotion()) return;
      setShaking(false);
      requestAnimationFrame(() => {
        setShaking(true);
        if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
        shakeTimerRef.current = window.setTimeout(() => setShaking(false), 320);
      });
    }, []);

    useEffect(() => {
      return () => {
        cancelScramble();
        if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
        if (debounceRef.current) window.clearTimeout(debounceRef.current);
      };
    }, [cancelScramble]);

    const runValidationNow = useCallback(
      (val: string, shakeOnInvalid = false) => {
        if (!validate) {
          setValidationState('idle');
          setValidationMsg(undefined);
          return;
        }
        const res = validate(val);
        if (!res) {
          setValidationState('idle');
          setValidationMsg(undefined);
          return;
        }
        setValidationState(res.valid ? 'valid' : 'invalid');
        setValidationMsg(res.message);
        if (!res.valid && shakeOnInvalid) {
          triggerShake();
        }
      },
      [validate, triggerShake],
    );

    // Debounced live validation (~250ms) after first user interaction
    useEffect(() => {
      if (!interacted || !validate) return;
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(() => {
        runValidationNow(value, false);
      }, 250);
      return () => {
        if (debounceRef.current) window.clearTimeout(debounceRef.current);
      };
    }, [value, interacted, validate, runValidationNow]);

    // Trigger micro-shake on failed form submit if invalid or externally errored
    useEffect(() => {
      if (submitAttempt === prevSubmitRef.current) return;
      prevSubmitRef.current = submitAttempt;
      setInteracted(true);
      if (externalError) {
        triggerShake();
      } else if (validate) {
        runValidationNow(value, true);
      }
    }, [submitAttempt, externalError, validate, value, runValidationNow, triggerShake]);

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      setFocused(true);
      onFocus?.(e);
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      setFocused(false);
      setInteracted(true);
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      runValidationNow(e.target.value, true);
      onBlur?.(e);
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      cancelScramble();
      if (!interacted) setInteracted(true);
      if (autofilled && !e.target.value) setAutofilled(false);
      onChange(e);
    };

    const handleAnimationStart = (e: React.AnimationEvent<HTMLInputElement>) => {
      if (e.animationName === 'ftiAutofillStart') {
        setAutofilled(true);
      }
    };

    const handleToggleReveal = () => {
      if (!isPasswordField) return;
      const inputEl = innerRef.current;
      const selStart = inputEl?.selectionStart ?? value.length;
      const selEnd = inputEl?.selectionEnd ?? value.length;
      const nextRevealed = !isRevealed;

      cancelScramble();
      setIsRevealed(nextRevealed);

      // Restore focus & caret position after React updates input `type`
      requestAnimationFrame(() => {
        if (inputEl) {
          inputEl.focus({ preventScroll: true });
          try {
            inputEl.setSelectionRange(selStart, selEnd);
          } catch {
            /* ignore if selectionRange unsupported */
          }
        }
      });

      if (!value || prefersReducedMotion()) return;

      const start = performance.now();
      const targetChars = Array.from(value);

      const step = (now: number) => {
        const elapsed = now - start;
        const progress = Math.min(1, elapsed / SCRAMBLE_DURATION_MS);
        const lockedCount = Math.floor(progress * targetChars.length);

        const frame = targetChars
          .map((ch, idx) => {
            if (idx < lockedCount) {
              return nextRevealed ? ch : '•';
            }
            return SCRAMBLE_GLYPHS[Math.floor(Math.random() * SCRAMBLE_GLYPHS.length)];
          })
          .join('');

        setScrambleText(frame);

        if (progress < 1) {
          scrambleRafRef.current = requestAnimationFrame(step);
        } else {
          scrambleRafRef.current = null;
          setScrambleText(null);
        }
      };

      scrambleRafRef.current = requestAnimationFrame(step);
    };

    const isFloated = focused || value.length > 0 || autofilled;
    const effectiveStatus: 'idle' | 'valid' | 'invalid' = externalError
      ? 'invalid'
      : interacted
        ? validationState
        : 'idle';

    const resolvedMessage = externalError
      ? externalErrorText
      : effectiveStatus === 'invalid'
        ? validationMsg
        : helperText;

    const describedBy = [ariaDescribedBy, resolvedMessage ? msgId : null].filter(Boolean).join(' ') || undefined;
    const inputType = isPasswordField ? (isRevealed ? 'text' : 'password') : type;

    const metCount = passwordRules ? passwordRules.filter((r) => r.met).length : 0;
    const totalRules = passwordRules?.length ?? 0;

    return (
      <div className={`fti-root ${className}`}>
        <div
          className={[
            'fti-field',
            isFloated ? 'is-floated' : '',
            focused ? 'is-focused' : '',
            effectiveStatus === 'valid' ? 'is-valid' : '',
            effectiveStatus === 'invalid' ? 'is-invalid' : '',
            shaking ? 'is-shaking' : '',
            isPasswordField ? 'has-toggle' : '',
            effectiveStatus !== 'idle' ? 'has-status' : '',
            scrambleText !== null ? 'is-scrambling' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <input
            ref={innerRef}
            id={inputId}
            className="fti-input"
            type={inputType}
            value={value}
            placeholder=" "
            aria-invalid={effectiveStatus === 'invalid' || undefined}
            aria-describedby={describedBy}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onChange={handleChange}
            onAnimationStart={handleAnimationStart}
            {...rest}
          />

          <label htmlFor={inputId} className="fti-label">
            {label}
          </label>

          <fieldset aria-hidden="true" className="fti-fieldset">
            <legend className="fti-legend">
              <span>{label}</span>
            </legend>
          </fieldset>

          {scrambleText !== null && (
            <span className="fti-scramble-overlay" aria-hidden="true">
              {scrambleText}
            </span>
          )}

          {effectiveStatus !== 'idle' && (
            <span className={`fti-status-icon fti-status-icon--${effectiveStatus}`} aria-hidden="true">
              {effectiveStatus === 'valid' ? (
                <svg viewBox="0 0 18 18" className="fti-svg-draw">
                  <path
                    d="M3.5 9.5L7.2 13.2L14.5 5.2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="fti-draw-check"
                  />
                </svg>
              ) : (
                <svg viewBox="0 0 18 18" className="fti-svg-draw">
                  <path
                    d="M5 5L13 13"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    className="fti-draw-x1"
                  />
                  <path
                    d="M13 5L5 13"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    className="fti-draw-x2"
                  />
                </svg>
              )}
            </span>
          )}

          {isPasswordField && (
            <button
              type="button"
              className="fti-eye-btn"
              aria-label={isRevealed ? hidePasswordLabel : showPasswordLabel}
              aria-pressed={isRevealed}
              onClick={handleToggleReveal}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
                <circle cx="12" cy="12" r="3" />
                <path
                  d="M3 3l18 18"
                  className={`fti-eye-slash${isRevealed ? ' is-open' : ''}`}
                />
              </svg>
            </button>
          )}
        </div>

        {(resolvedMessage || (passwordRules && passwordRules.length > 0)) && (
          <div className="fti-meta">
            {resolvedMessage && (
              <p
                id={msgId}
                className={`fti-msg${effectiveStatus === 'invalid' ? ' is-error' : ''}`}
                role={effectiveStatus === 'invalid' ? 'alert' : undefined}
              >
                {resolvedMessage}
              </p>
            )}

            {showStrengthBar && totalRules > 0 && value.length > 0 && (
              <div className="fti-strength-bars" aria-hidden="true">
                {Array.from({ length: totalRules }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`fti-strength-bar${metCount > idx ? ` is-lvl-${metCount}` : ''}`}
                  />
                ))}
              </div>
            )}

            {passwordRules && passwordRules.length > 0 && (
              <ul className="fti-rules" aria-live="polite">
                {passwordRules.map((rule) => (
                  <li key={rule.label} className={`fti-rule${rule.met ? ' is-met' : ''}`}>
                    {rule.met ? <Check size={11} aria-hidden="true" /> : <Circle size={11} aria-hidden="true" />}
                    <span>{rule.label}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    );
  },
);

export default FloatingTextInput;
