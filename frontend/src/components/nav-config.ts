export interface NavItem { name: string; href: string; icon: string; aliases?: string[] }
export interface NavSection { label: string; items: NavItem[] }

export const NAV_SECTIONS: NavSection[] = [
  { label: '', items: [{ name: 'Overview', href: '/dashboard', icon: 'home' }] },
  { label: 'People', items: [
    { name: 'Users & Classes', href: '/dashboard/users', icon: 'group' },
    { name: 'Assignments', href: '/dashboard/assignments', icon: 'description' },
    { name: 'WhatsApp', href: '/dashboard/whatsapp', icon: 'chat' },
  ] },
  { label: 'Engine', items: [
    { name: 'AI Operations', href: '/dashboard/ai-operations', icon: 'smart_toy', aliases: ['/dashboard/ai'] },
    { name: 'Queues & Jobs', href: '/dashboard/queues', icon: 'schedule' },
  ] },
  { label: 'Products', items: [
    { name: 'ChirpAgent', href: '/dashboard/chirpagent', icon: 'auto_awesome' },
    { name: 'ChirpPartner', href: '/dashboard/chirppartner', icon: 'handshake' },
    { name: 'Billing & Payments', href: '/dashboard/billing-payments', icon: 'credit_card', aliases: ['/dashboard/billing'] },
  ] },
  { label: 'System', items: [
    { name: 'System Settings', href: '/dashboard/settings', icon: 'settings' },
    { name: 'Audit Logs', href: '/dashboard/audit', icon: 'verified' },
  ] },
];

export const ALL_NAV_ITEMS = NAV_SECTIONS.flatMap((section) => section.items);

export function isActive(pathname: string, item: NavItem): boolean {
  const paths = [item.href, ...(item.aliases ?? [])];
  return paths.some((href) => (href === '/dashboard' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)));
}

export function currentSection(pathname: string): { section: string; item: NavItem | undefined } {
  for (const section of NAV_SECTIONS) {
    const item = section.items.find((candidate) => isActive(pathname, candidate));
    if (item) return { section: section.label, item };
  }
  return { section: '', item: undefined };
}
