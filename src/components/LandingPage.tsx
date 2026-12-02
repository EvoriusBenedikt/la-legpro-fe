import { setSetting } from '../settings';
import { useLocale } from '../i18n';
import { LANDING_CONTENT, type LandingLocale } from '../data/landingContent';
import { LandingNavbar } from './landing/LandingNavbar';
import { HeroSection } from './landing/HeroSection';
import { RegulatoryStrip } from './landing/RegulatoryStrip';
import { CapabilitiesBento } from './landing/CapabilitiesBento';
import { ProductTeaserTabs } from './landing/ProductTeaserTabs';
import { HowItWorksSection } from './landing/HowItWorksSection';
import { ImpactComparison } from './landing/ImpactComparison';
import { SecurityArchitecture } from './landing/SecurityArchitecture';
import { FaqAccordion } from './landing/FaqAccordion';
import { DemoRequestSection } from './landing/DemoRequestSection';
import { LandingFooter } from './landing/LandingFooter';
import './LandingPage.css';

export default function LandingPage() {
  const locale = useLocale();
  const lang: LandingLocale = locale === 'en' ? 'en' : 'id';
  const copy = LANDING_CONTENT[lang];

  return (
    <div className="lp">
      <LandingNavbar
        content={copy.nav}
        locale={lang}
        onLocaleChange={(next) => setSetting('locale', next)}
      />
      <HeroSection content={copy.hero} />
      <RegulatoryStrip content={copy.regulatory} />
      <CapabilitiesBento content={copy.capabilities} />
      <ProductTeaserTabs content={copy.teaser} />
      <HowItWorksSection content={copy.how} />
      <ImpactComparison content={copy.impact} />
      <SecurityArchitecture content={copy.security} />
      <FaqAccordion content={copy.faq} />
      <DemoRequestSection content={copy.demo} />
      <LandingFooter nav={copy.nav} footer={copy.footer} />
    </div>
  );
}
