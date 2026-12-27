import { NavLink } from 'react-router-dom';

const navItems = [
  { to: '/', label: 'Modellezés' },
  { to: '/modell-valosag', label: 'Modell kontra valóság' },
  { to: '/torteneti', label: 'Történeti' },
  { to: '/kutatasok', label: 'Kutatások' },
];

export default function Sidebar() {
  return (
    <aside className="w-56 bg-gray-900 border-r border-gray-800 p-4 flex-shrink-0">
      <nav className="space-y-1">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `block px-3 py-2 rounded text-sm transition-colors ${
                isActive
                  ? 'bg-gray-800 text-white font-medium'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/50'
              }`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
      <a
        href="https://github.com/ZoliQua/Magyar-Valasztas-Modellezo/blob/main/CHANGELOG.md"
        target="_blank"
        rel="noopener noreferrer"
        title="Változásnapló"
        className="fixed bottom-3 left-7 text-xs text-gray-500 hover:text-gray-300 font-data"
      >
        v{__APP_VERSION__}
      </a>
    </aside>
  );
}
