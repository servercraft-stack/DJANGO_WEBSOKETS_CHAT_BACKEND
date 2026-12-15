import { useAuthStore } from '../store/authStore';
import { useThemeStore } from '../store/themeStore';

interface SideNavBarProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  pendingRequestCount?: number;
}

export default function SideNavBar({ activeTab, onTabChange, pendingRequestCount = 0 }: SideNavBarProps) {
  const user = useAuthStore((s) => s.user);
  const { theme, toggleTheme } = useThemeStore();

  const mainTabs = [
    { id: 'chats', icon: 'chat', label: 'Chats' },
    { id: 'contacts', icon: 'group', label: 'Contacts' },
    { id: 'friends', icon: 'people', label: 'Friends', badge: pendingRequestCount },
    ...(user && (user.is_superuser || user.user_type === 'admin' || user.is_staff) ? [{ id: 'admin', icon: 'admin_panel_settings', label: 'Admin' }] : []),
    { id: 'settings', icon: 'settings', label: 'Settings' },
  ];

  const footerTabs = [
    { id: 'help', icon: 'help', label: 'Help' },
  ];

  const themeIcon = theme === 'light' ? 'dark_mode' : 'light_mode';
  const themeLabel = theme === 'light' ? 'Dark mode' : 'Light mode';

  const getInitials = () => {
    if (!user) return '?';
    return (user.first_name?.[0] || '') + (user.last_name?.[0] || '');
  };

  const getAvatarUrl = () => {
    if (user?.avatar) {
      return user.avatar.startsWith('http') ? user.avatar : `${window.location.origin}${user.avatar}`;
    }
    return null;
  };

  return (
    <nav className="w-[72px] h-screen flex-shrink-0 flex flex-col items-center py-3 z-20 bg-whatsapp-panel-header border-r border-whatsapp-border">
      {/* User Avatar at top */}
      <div className="mb-6 pt-1 flex flex-col items-center">
        <div className="relative group cursor-pointer">
          <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-whatsapp-border group-hover:border-whatsapp-teal transition-all duration-200">
            {getAvatarUrl() ? (
              <img
                alt={user?.display_name || 'User profile'}
                className="w-full h-full object-cover"
                src={getAvatarUrl()!}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-whatsapp-teal text-white font-bold text-sm">
                {getInitials()}
              </div>
            )}
          </div>
          <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-whatsapp-online rounded-full border-2 border-whatsapp-panel-header" />
        </div>
      </div>

      {/* Main Navigation Links */}
      <div className="flex-1 flex flex-col gap-3 w-full px-2">
        {mainTabs.map((tab) => (
          <button
            key={tab.id}
            aria-current={activeTab === tab.id ? 'page' : undefined}
            aria-label={tab.label}
            onClick={() => onTabChange(tab.id)}
            className={`w-full flex flex-col items-center justify-center py-3 rounded-xl transition-all duration-200 relative ${
              activeTab === tab.id
                ? 'text-whatsapp-teal bg-whatsapp-green-light/30'
                : 'text-whatsapp-text-secondary hover:text-whatsapp-text hover:bg-whatsapp-hover'
            }`}
          >
            <div className="relative">
              <span
                className="material-symbols-outlined transition-all duration-200"
                style={{ 
                  fontSize: '24px',
                  fontVariationSettings: activeTab === tab.id ? "'FILL' 1" : "'FILL' 0"
                }}
              >
                {tab.icon}
              </span>
              {tab.badge && tab.badge > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-whatsapp-unread text-white text-[10px] font-bold leading-none">
                  {tab.badge > 99 ? '99+' : tab.badge}
                </span>
              )}
            </div>
            <span className="font-label-sm text-label-sm mt-1 transition-colors">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Footer Navigation Links */}
      <div className="w-full flex flex-col gap-3 px-2 pb-2">
        {/* Dark mode toggle */}
        <button
          aria-label={themeLabel}
          onClick={toggleTheme}
          className="w-full flex flex-col items-center justify-center py-3 rounded-xl text-whatsapp-text-secondary hover:text-whatsapp-text hover:bg-whatsapp-hover transition-all duration-200"
        >
          <span className="material-symbols-outlined transition-transform duration-200 hover:rotate-12" style={{ fontSize: '22px' }}>
            {themeIcon}
          </span>
          <span className="font-label-sm text-label-sm mt-1 text-[10px]">Theme</span>
        </button>
        {footerTabs.map((tab) => (
          <button
            key={tab.id}
            aria-label={tab.label}
            onClick={() => onTabChange(tab.id)}
            className="w-full flex flex-col items-center justify-center py-3 rounded-xl text-whatsapp-text-secondary hover:text-whatsapp-text hover:bg-whatsapp-hover transition-all duration-200"
          >
            <span className="material-symbols-outlined" style={{ fontSize: '22px' }}>{tab.icon}</span>
            <span className="font-label-sm text-label-sm mt-1 text-[10px]">{tab.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
