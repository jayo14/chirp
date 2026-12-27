import { Agent } from './agent';
import { Audiences } from './audiences';
import { Closing, Footer } from './closing';
import { Covers, Faq } from './features';
import { Nav } from './nav';
import { Hero } from './hero';
import { Pricing } from './pricing';
import { HowItWorks, ReadsStrip, Worry } from './story';

export function Landing() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#FAF8EE] font-[family-name:var(--font-figtree)] text-[#1B5E3B]">
      <Nav />
      <main>
        <Hero />
        <ReadsStrip />
        <Audiences />
        <HowItWorks />
        <Agent />
        <Covers />
        <Worry />
        <Pricing />
        <Faq />
        <Closing />
      </main>
      <Footer />
    </div>
  );
}
