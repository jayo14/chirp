import Link from 'next/link';

const NAV_LINKS = [
  { name: 'Features', href: '#features' },
  { name: 'How it works', href: '#how-it-works' },
  { name: 'Pricing', href: '#pricing' },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-cream text-ink">
      <nav className="sticky top-0 z-40 border-b border-hair bg-background/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <Link
              href="/"
              className="flex items-center gap-2"
              aria-label="Chirp home"
            >
              <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-primary">
                <span className="text-white text-sm font-bold">C</span>
              </div>
              <span className="font-heading font-bold text-xl tracking-tight">Chirp</span>
            </Link>

            <div className="hidden md:flex items-center gap-8 text-sm font-medium">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.name}
                  href={link.href}
                  className="text-muted-foreground hover:text-primary transition-colors"
                >
                  {link.name}
                </Link>
              ))}
              <Link
                href="/login"
                className="flex items-center gap-2 rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:bg-primary hover:text-white transition-colors"
              >
                <span>Sign in</span>
              </Link>
            </div>

            <div className="md:hidden flex items-center gap-2">
              <Link
                href="/login"
                className="flex items-center gap-2 rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:bg-primary hover:text-white transition-colors"
              >
                <span>Sign in</span>
              </Link>
            </div>
          </div>
        </div>
      </nav>

      <section className="relative pt-20 pb-24 px-6 overflow-hidden">
        <div className="max-w-7xl mx-auto text-center">
          <h1 className="font-heading text-5xl md:text-7xl font-bold tracking-tight leading-tight mb-6">
            Run your class assignments on WhatsApp
          </h1>
          <p className="text-lg md:text-xl text-muted-foreground mb-10 max-w-2xl mx-auto leading-relaxed">
            Chirp is the control plane for educators who publish assignments, send
            reminders, and track delivery—straight from WhatsApp to every student group.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/login"
              className="flex items-center justify-center gap-2 rounded-lg bg-primary px-8 py-4 text-white font-semibold text-lg hover:bg-primary/90 transition-colors"
            >
              Get started
            </Link>
            <Link
              href="#features"
              className="flex items-center justify-center gap-2 rounded-lg border border-line bg-background px-8 py-4 text-ink font-semibold text-lg hover:bg-muted transition-colors"
            >
              Explore features
            </Link>
          </div>

          <div className="mt-16 relative">
            <div className="absolute inset-0 bg-primary/5 rounded-2xl -z-10" />
            <div className="grid gap-6 lg:grid-cols-3 items-start">
              <div className="p-6 rounded-xl bg-surface border border-line">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                  <span className="text-primary font-bold">📚</span>
                </div>
                <h3 className="font-heading font-semibold text-lg mb-2">Assignments</h3>
                <p className="text-sm text-muted-foreground">
                  Publish and manage class assignments from one dashboard.
                </p>
              </div>
              <div className="p-6 rounded-xl bg-surface border border-line">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                  <span className="text-primary font-bold">📱</span>
                </div>
                <h3 className="font-heading font-semibold text-lg mb-2">WhatsApp delivery</h3>
                <p className="text-sm text-muted-foreground">
                  Reminders and notifications reach students where they already are.
                </p>
              </div>
              <div className="p-6 rounded-xl bg-surface border border-line">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                  <span className="text-primary font-bold">✅</span>
                </div>
                <h3 className="font-heading font-semibold text-lg mb-2">Delivery tracking</h3>
                <p className="text-sm text-muted-foreground">
                  See sent, pending, and failed status in real time.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="py-24 px-6 bg-surface">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="font-heading text-3xl md:text-4xl font-bold mb-4">Everything you need</h2>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              Built for schools, tutors, and coaching centers that run on WhatsApp.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {[
              {
                title: 'Assignment publishing',
                description: 'Create assignments, set deadlines, and publish them to class groups with one click.',
              },
              {
                title: 'Reminder automation',
                description: 'Automated reminders before due dates so students never miss a submission.',
              },
              {
                title: 'Delivery analytics',
                description: 'Track sent, delivered, and failed messages per assignment and class.',
              },
              {
                title: 'Administrator roles',
                description: 'Invite co-admins with scoped permissions and manage access from the dashboard.',
              },
              {
                title: 'Audit trail',
                description: 'Every action is logged—who changed what, and when.',
              },
              {
                title: 'System settings',
                description: 'Configure platform settings as key/value pairs, with secrets masked.',
              },
            ].map((feature, i) => (
              <div
                key={i}
                className="p-8 rounded-xl border border-line bg-background hover:border-primary/20 transition-colors"
              >
                <h3 className="font-heading font-semibold text-lg mb-3">{feature.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="py-24 px-6 bg-background">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="font-heading text-3xl md:text-4xl font-bold mb-4">How it works</h2>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              From setup to your first published assignment in minutes.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 text-center">
            {[
              { step: '1', title: 'Connect WhatsApp', text: 'Link your WhatsApp business number to the gateway.' },
              { step: '2', title: 'Add administrators', text: 'Invite co-admins and assign roles from the dashboard.' },
              { step: '3', title: 'Publish assignments', text: 'Create assignments and send them to class groups.' },
            ].map((step) => (
              <div key={step.step} className="space-y-4">
                <div className="w-12 h-12 rounded-full bg-primary flex items-center justify-center mx-auto mb-2">
                  <span className="text-white font-heading font-bold text-xl">{step.step}</span>
                </div>
                <h3 className="font-heading font-semibold text-lg">{step.title}</h3>
                <p className="text-sm text-muted-foreground">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="py-24 px-6 bg-surface">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="font-heading text-3xl md:text-4xl font-bold mb-4">Simple, transparent pricing</h2>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              Start free. Scale as you grow.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {[
              {
                name: 'Starter',
                price: '₦0',
                period: '/month',
                description: 'For individual teachers and tutors.',
                features: ['Up to 5 classes', '100 messages/month', 'Basic analytics'],
                cta: 'Get started',
                highlighted: false,
              },
              {
                name: 'Pro',
                price: '₦5,000',
                period: '/month',
                description: 'For growing coaching centers.',
                features: ['Unlimited classes', '10,000 messages/month', 'Delivery analytics', 'Administrator roles'],
                cta: 'Start free trial',
                highlighted: true,
              },
              {
                name: 'Institution',
                price: 'Contact us',
                period: '',
                description: 'For schools and universities.',
                features: ['Everything in Pro', 'Custom integrations', 'Dedicated support', 'SLA'],
                cta: 'Talk to sales',
                highlighted: false,
              },
            ].map((plan, i) => (
              <div
                key={i}
                className={`rounded-2xl border p-8 ${
                  plan.highlighted ? 'border-primary bg-primary/5' : 'border-line bg-background'
                }`}
              >
                <h3 className="font-heading font-semibold text-lg mb-2">{plan.name}</h3>
                <div className="mb-6">
                  <span className="font-heading font-bold text-2xl">{plan.price}</span>
                  <span className="text-muted-foreground text-sm">{plan.period}</span>
                </div>
                <p className="text-sm text-muted-foreground mb-6">{plan.description}</p>
                <ul className="space-y-3 mb-8 text-sm">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-center gap-2 text-ink">
                      <span className="text-primary">✓</span>
                      {f}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/login"
                  className={`block text-center rounded-lg px-6 py-3 text-sm font-semibold transition-colors ${
                    plan.highlighted
                      ? 'bg-primary text-white hover:bg-primary/90'
                      : 'border border-line text-ink hover:bg-muted'
                  }`}
                >
                  {plan.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-24 px-6">
        <div className="max-w-3xl mx-auto text-center">
          <h2 className="font-heading text-3xl md:text-4xl font-bold mb-6">Ready to get started?</h2>
          <p className="text-lg text-muted-foreground mb-10">
            Join educators already running their class assignments on WhatsApp.
          </p>
          <Link
            href="/login"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-8 py-4 text-white font-semibold text-lg hover:bg-primary/90 transition-colors"
          >
            Sign in to your dashboard
          </Link>
        </div>
      </section>

      <footer className="border-t border-hair py-12 px-6 bg-background">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-6">
          <div className="flex items-center gap-2">
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary">
              <span className="text-white text-xs font-bold">C</span>
            </div>
            <span className="font-heading font-semibold">Chirp</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Chirp Class Assignment Bot. All rights reserved.
          </p>
          <div className="flex items-center gap-6 text-sm">
            <Link href="/login" className="text-muted-foreground hover:text-ink transition-colors">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
