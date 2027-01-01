import { Closing } from './closing';
import { Covers } from './covers';
import { Faq } from './faq';
import { Hero } from './hero';
import { Nav } from './nav';
import { Pricing } from './pricing';
import { HowItWorks, ReadsStrip, Worry } from './story';

export function Landing() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#FAF8EE] font-[family-name:var(--font-figtree)] text-[#12291C]">
      <Nav />
      <main>
        <Hero />
        <ReadsStrip />
        <Worry />
        <HowItWorks />
        <Covers />
        <Pricing />
        <Faq />
      </main>
      <Closing />
    </div>
  );
}
