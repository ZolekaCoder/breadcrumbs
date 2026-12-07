// The menu shared by the landing page and the two reading pages. Each tab is
// its own page, so the current one is marked for screen readers and styled.
const links = [
  { href: '/#clues', label: 'See the clues', path: '' },
  { href: '/how-it-works', label: 'How it works', path: '/how-it-works' },
  { href: '/for-parents', label: 'For parents', path: '/for-parents' },
];

export const currentPath = () => window.location.pathname.replace(/\/$/, '');

export default function SiteNav() {
  const here = currentPath();
  return (
    <header className="nav">
      <a className="wordmark" href="/" aria-label="Breadcrumbs home">
        breadcrumbs
      </a>
      <nav aria-label="Main">
        <ul>
          {links.map((l) => (
            <li key={l.href}>
              <a
                href={here === '' && l.path === '' ? '#clues' : l.href}
                aria-current={l.path !== '' && l.path === here ? 'page' : undefined}
              >
                {l.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
