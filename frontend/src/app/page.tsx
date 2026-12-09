import Link from 'next/link';
import type { Metadata } from 'next';
import { Icon } from '@/components/ui/icon';

export const metadata: Metadata = {
  title: {
    template: '%s | Chirp',
    default: 'Chirp — Never miss an assignment again',
  },
  description:
    'Capture class assignments from connected WhatsApp groups, review and publish them, and keep deadlines visible with reminders. The WhatsApp assignment assistant for connected class groups.',
  keywords: [
    'WhatsApp assignment assistant',
    'class assignment bot',
    'homework reminder',
    'class group manager',
    'assignment capture',
    'deadline reminder',
    'Chirp',
  ],
  authors: [{ name: 'Chirp', url: 'https://chirp.example.edu' }],
  creator: 'Chirp',
  publisher: 'Chirp',
  category: 'education',
  openGraph: {
    title: 'Chirp — Never miss an assignment again',
    description:
      'Capture class assignments from connected WhatsApp groups, review and publish them, and keep deadlines visible with reminders.',
    type: 'website',
    locale: 'en_US',
    siteName: 'Chirp',
    url: 'https://chirp.example.edu/',
    images: [
      {
        url: '/opengraph-image.png',
        width: 1200,
        height: 630,
        alt: 'Chirp — WhatsApp assignment assistant',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Chirp — Never miss an assignment again',
    description:
      'Capture class assignments from connected WhatsApp groups, review and publish them, and keep deadlines visible with reminders.',
    images: ['/opengraph-image.png'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  alternates: {
    canonical: 'https://chirp.example.edu/',
  },
};

const capabilities = [
  {
    number: '01',
    title: 'Capture',
    copy: 'Assignments posted in a connected class group are collected for review.',
    icon: 'inbox',
  },
  {
    number: '02',
    title: 'Notify',
    copy: 'Publish an assignment and send its details to the class WhatsApp group.',
    icon: 'chat',
  },
  {
    number: '03',
    title: 'Remind',
    copy: 'Schedule reminders so the class has the deadline in view.',
    icon: 'notifications',
  },
];

function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" aria-label="Chirp home" className={`inline-flex items-center gap-2 text-chirp-forest ${light ? 'text-cream' : ''}`}>
      <span className="grid h-9 w-9 place-items-center rounded-full bg-current">
        <Icon name="chat" className={`h-5 w-5 ${light ? 'text-chirp-forest' : 'text-cream'}`} />
      </span>
      <span className="font-heading text-[26px] font-black tracking-tight">Chirp</span>
    </Link>
  );
}

export default function LandingPage() {
  return (
    <main className="landing-page min-h-screen overflow-hidden bg-cream text-chirp-forest">
      <header className="landing-header relative z-10 px-4 pt-4 sm:px-8">
        <div className="mx-auto flex max-w-[1100px] items-center justify-between rounded-full border border-chirp-forest/10 bg-white px-5 py-2.5 shadow-[0_12px_35px_rgba(27,94,59,.08)] sm:px-6">
          <Brand />
          <nav aria-label="Main navigation" className="hidden items-center gap-8 text-[15px] font-semibold lg:flex">
            <a href="#ecosystem" className="landing-link">Ecosystem</a>
            <a href="#how" className="landing-link">How it works</a>
            <a href="#chirpagent" className="landing-link">ChirpAgent</a>
            <a href="#chirppartner" className="landing-link">ChirpPartner</a>
          </nav>
          <Link href="/login" className="landing-button min-h-11 px-5 text-sm">Open dashboard</Link>
        </div>
      </header>

      <section className="landing-hero relative mx-4 -mt-[84px] rounded-[36px] px-5 pb-16 pt-36 text-center sm:mx-6 sm:rounded-[56px] sm:px-10 sm:pb-24 sm:pt-[150px]">
        <div className="landing-wrap relative z-[1]">
          <span className="landing-pill"><i /> WhatsApp assignment assistant</span>
          <h1 className="landing-title mx-auto mt-5 max-w-[1100px] font-heading font-black tracking-[-.055em]">
            Never miss an <span className="landing-highlight">assignment</span><br className="hidden lg:block"/> again.
          </h1>
          <p className="mx-auto mt-7 max-w-[560px] text-lg leading-relaxed text-chirp-forest/85 sm:text-[21px]">
            Chirp catches assignment posts in your class group, helps admins publish them, and sends deadline reminders.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3.5">
            <Link href="/login" className="landing-button min-h-14 px-7">Open the admin dashboard</Link>
            <a href="#how" className="landing-button landing-button-outline min-h-14 px-7">See how it works</a>
          </div>

          <div className="landing-flow mx-auto mt-14 grid max-w-[1120px] items-center gap-7 lg:mt-20 lg:grid-cols-[1fr_300px_1fr] lg:gap-8">
            <article className="landing-message-card text-left">
              <p className="landing-overline mb-3">01 · Capture</p>
              <div className="flex items-center gap-3">
                <span className="landing-avatar">A</span>
                <div><strong className="block text-sm">Class group message</strong><span className="text-xs text-ink/55">Assignment details shared</span></div>
              </div>
              <p className="mt-4 border-t border-line pt-4 text-[15px] leading-relaxed">A new assignment post is ready for the admin to review.</p>
              <div className="mt-4 flex gap-1.5" aria-hidden="true"><i className="landing-status-check"/><i className="landing-status-check"/><i className="landing-status-check"/></div>
            </article>

            <div className="landing-mascot mx-auto grid place-items-center" role="img" aria-label="Chirp mascot holding a checklist">
              <span className="landing-rays" aria-hidden="true"><i/><i/><i/></span>
              <div className="landing-mascot-bubble"><span className="landing-face" aria-hidden="true"><i/><i/><b/></span></div>
              <div className="landing-checklist" aria-hidden="true"><i/><i/><i/></div>
              <span className="landing-saved">Saved for review</span>
            </div>

            <div className="text-left">
              <p className="landing-overline mb-3">02 · Notify</p>
              <article className="landing-message-card flex items-center gap-3 !p-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-chirp-soft text-chirp-forest"><Icon name="chat" className="h-6 w-6" /></span>
                <div><span className="text-xs text-ink/55">Chirp · assignment update</span><strong className="mt-0.5 block font-heading text-lg font-extrabold">Class notified</strong><span className="text-sm">Published assignment details</span></div>
              </article>
              <article className="landing-reminder mt-3 rounded-2xl p-4 text-left text-cream">
                <p className="landing-overline text-chirp-fresh">03 · Remind</p>
                <strong className="mt-1 block font-heading text-lg font-extrabold">Deadline reminder</strong>
                <span className="text-sm text-cream/80">A scheduled nudge for the class</span>
              </article>
            </div>
          </div>
        </div>
      </section>

      <section className="landing-problem relative mx-4 mt-4 grid min-h-[420px] place-items-center overflow-hidden rounded-[36px] px-6 py-24 text-center text-cream sm:mx-6 sm:min-h-[520px] sm:rounded-[56px]">
        <span className="landing-chat-float left-[7%] top-14">What’s due?</span>
        <span className="landing-chat-float right-[8%] top-20">Where was that deadline?</span>
        <span className="landing-chat-float bottom-16 left-[12%]">Did anyone save the assignment?</span>
        <span className="landing-chat-float bottom-14 right-[7%]">I missed the message.</span>
        <div className="relative max-w-[980px]">
          <p className="landing-overline text-chirp-fresh">The problem</p>
          <h2 className="mt-5 font-heading text-4xl font-black leading-[.97] tracking-tight sm:text-6xl lg:text-[88px]">Group chats bury deadlines. <span className="text-chirp-fresh">Chirp brings them back.</span></h2>
        </div>
      </section>

      <section id="ecosystem" className="landing-wrap scroll-mt-10 py-20 sm:py-28">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-6 sm:mb-12">
          <h2 className="max-w-[700px] font-heading text-5xl font-black leading-[.94] tracking-tight sm:text-7xl">One chirp.<br/>A class on track.</h2>
          <p className="max-w-[380px] text-lg leading-relaxed text-ink/75">From the first assignment post to the reminder, Chirp gives admins a clear way to keep class work moving.</p>
        </div>
        <div className="landing-ecosystem-grid grid grid-cols-1 gap-5 lg:grid-cols-6">
          <article className="landing-core-card relative min-h-[410px] overflow-hidden rounded-[36px] p-7 text-cream sm:p-10 lg:col-span-4">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-chirp-fresh text-chirp-forest"><Icon name="chat" className="h-8 w-8"/></span>
            <h3 className="mt-5 font-heading text-5xl font-black">Chirp</h3>
            <p className="mt-3 max-w-[390px] text-lg leading-relaxed text-cream/90">Assignment capture, admin review, class notifications and deadline reminders for connected WhatsApp groups.</p>
            <Link href="/login" className="landing-button landing-button-light mt-6 min-h-12 px-6">Open dashboard</Link>
            <div className="landing-week-card hidden sm:block" aria-hidden="true"><span>Assignment workflow</span><i/><i/><i/></div>
            <div className="landing-reminder-card hidden sm:block" aria-hidden="true"><strong>Reminder scheduled</strong><span>Based on the assignment deadline</span></div>
          </article>
          <article id="chirpagent" className="landing-secondary-card scroll-mt-8 rounded-[36px] p-7 sm:p-8 lg:col-span-2">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-chirp-soft text-chirp-forest"><Icon name="smart_toy" className="h-7 w-7"/></span>
            <h3 className="mt-5 font-heading text-3xl font-black">ChirpAgent</h3>
            <p className="mt-3 leading-relaxed text-ink/75">AI generation workflows are not supported in the current deployment yet.</p>
            <Link href="/dashboard/chirpagent" className="mt-5 inline-flex min-h-11 items-center font-bold text-chirp-forest underline-offset-4 hover:underline">See current status <Icon name="arrow_forward" className="ml-2 h-4 w-4"/></Link>
          </article>
          <article id="chirppartner" className="landing-partner-card scroll-mt-8 flex flex-wrap items-center justify-between gap-7 rounded-[36px] p-7 sm:p-10 lg:col-span-6">
            <div className="max-w-[470px]"><span className="grid h-14 w-14 place-items-center rounded-2xl bg-chirp-forest text-cream"><Icon name="print" className="h-7 w-7"/></span><h3 className="mt-5 font-heading text-4xl font-black">ChirpPartner</h3><p className="mt-3 text-lg leading-relaxed">Print partner ordering and fulfilment are not supported in the current deployment yet.</p></div>
            <Link href="/dashboard/chirppartner" className="landing-button landing-button-outline min-h-12 px-6">See current status</Link>
          </article>
        </div>
      </section>

      <section id="how" className="landing-wrap scroll-mt-10 pb-24 pt-10 sm:pb-32">
        <h2 className="text-center font-heading text-5xl font-black leading-[.95] tracking-tight sm:text-7xl">Three steps. Less chasing.</h2>
        <div className="mt-12 grid gap-5 lg:mt-16 lg:grid-cols-3">
          {capabilities.map((item, index) => <article key={item.number} className={`landing-step-card ${index === 1 ? 'landing-step-dark' : ''} ${index === 2 ? 'landing-step-green' : ''}`}><span className="landing-step-number">{item.number}</span><Icon name={item.icon} className="mt-7 h-7 w-7"/><h3 className="mt-3 font-heading text-3xl font-black">{item.title}</h3><p className="mt-2 max-w-[330px] leading-relaxed opacity-80">{item.copy}</p></article>)}
        </div>
      </section>

      <section id="join" className="landing-join relative mx-4 mb-4 overflow-hidden rounded-[36px] px-6 py-16 text-cream sm:mx-6 sm:rounded-[56px] sm:px-14 sm:py-24">
        <div className="landing-wrap relative z-[1]">
          <Icon name="chat" className="h-16 w-16 text-chirp-fresh" />
          <h2 className="mt-5 max-w-[900px] font-heading text-5xl font-black leading-[.92] tracking-tight sm:text-7xl lg:text-[112px]">Give your class a better way to keep up.</h2>
          <Link href="/login" className="landing-button landing-button-light mt-8 min-h-14 px-7">Open the admin dashboard</Link>
        </div>
      </section>

      <footer className="landing-wrap py-14 sm:py-20">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_repeat(3,1fr)]">
          <div><Brand/><p className="mt-4 max-w-[320px] leading-relaxed text-ink/70">A WhatsApp assignment assistant for connected class groups.</p><Link href="/login" className="landing-button mt-5 min-h-12 px-6">Open dashboard</Link></div>
          <div><p className="landing-overline text-ink/55">Product</p><ul className="landing-footer-list"><li><a href="#ecosystem">Chirp</a></li><li><a href="#chirpagent">ChirpAgent</a></li><li><a href="#chirppartner">ChirpPartner</a></li></ul></div>
          <div><p className="landing-overline text-ink/55">Explore</p><ul className="landing-footer-list"><li><a href="#how">How it works</a></li><li><Link href="/login">Admin sign in</Link></li></ul></div>
          <div><p className="landing-overline text-ink/55">Workspace</p><ul className="landing-footer-list"><li><Link href="/dashboard">Dashboard</Link></li><li><Link href="/dashboard/whatsapp">WhatsApp status</Link></li></ul></div>
        </div>
        <div className="mt-12 flex flex-wrap justify-between gap-4 border-t border-chirp-forest/15 pt-5 text-sm text-ink/65"><span>© {new Date().getFullYear()} Chirp</span><span>Built for class groups</span></div>
      </footer>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'Organization',
                '@id': `${process.env.NEXT_PUBLIC_SITE_URL || 'https://chirp.example.edu'}#organization`,
                name: 'Chirp',
                url: process.env.NEXT_PUBLIC_SITE_URL || 'https://chirp.example.edu',
                logo: `${process.env.NEXT_PUBLIC_SITE_URL || 'https://chirp.example.edu'}/opengraph-image.png`,
                description:
                  'WhatsApp assignment assistant for connected class groups — capture assignments, publish them, and send deadline reminders.',
                sameAs: [],
              },
              {
                '@type': 'WebSite',
                '@id': `${process.env.NEXT_PUBLIC_SITE_URL || 'https://chirp.example.edu'}#website`,
                url: process.env.NEXT_PUBLIC_SITE_URL || 'https://chirp.example.edu',
                name: 'Chirp',
                description:
                  'Capture class assignments from connected WhatsApp groups, review and publish them, and keep deadlines visible with reminders.',
                publisher: {
                  '@id': `${process.env.NEXT_PUBLIC_SITE_URL || 'https://chirp.example.edu'}#organization`,
                },
                potentialAction: {
                  '@type': 'SearchAction',
                  target: `${process.env.NEXT_PUBLIC_SITE_URL || 'https://chirp.example.edu'}/dashboard/search?q={search_term_string}`,
                  'query-input': 'required name=search_term_string',
                },
              },
              {
                '@type': 'BreadcrumbList',
                itemListElement: [
                  {
                    '@type': 'ListItem',
                    position: 1,
                    name: 'Home',
                    item: process.env.NEXT_PUBLIC_SITE_URL || 'https://chirp.example.edu',
                  },
                  {
                    '@type': 'ListItem',
                    position: 2,
                    name: 'Admin Dashboard',
                    item: `${process.env.NEXT_PUBLIC_SITE_URL || 'https://chirp.example.edu'}/dashboard`,
                  },
                ],
              },
            ],
          }),
        }}
      />
    </main>
  );
}
