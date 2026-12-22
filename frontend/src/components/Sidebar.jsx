import React from 'react';
import {
  LayoutDashboard,
  UploadCloud,
  Target,
  AlertTriangle,
  ShieldAlert,
  Activity,
  FileText,
  Layers,
  ShieldCheck,
} from 'lucide-react';

export default function Sidebar({
  activeTab,
  setActiveTab,
  onSelectTab,
  onNavigate,
  mobileOpen = false,
  onClose,
}) {
  const handleTabClick = (id) => {
    if (typeof onSelectTab === 'function') {
      onSelectTab(id);
    } else if (typeof setActiveTab === 'function') {
      setActiveTab(id);
    } else if (typeof onNavigate === 'function') {
      onNavigate(id);
    }
    onClose?.();
  };

  const navSections = [
    {
      title: 'Executive Intelligence',
      items: [
        { id: 'overview', label: 'Overview Dashboard', icon: LayoutDashboard },
      ],
    },
    {
      title: 'Project Data',
      items: [
        { id: 'upload', label: 'Document Ingestion', icon: UploadCloud },
      ],
    },
    {
      title: 'Specialized Agents',
      items: [
        { id: 'scope', label: 'Scope & Deliverables', icon: Target },
        { id: 'risks', label: 'Risk & Forecasting', icon: AlertTriangle },
        { id: 'blockers', label: 'Blockers & Action Items', icon: ShieldAlert },
      ],
    },
    {
      title: 'Project Intelligence',
      items: [
        { id: 'health_intelligence', label: 'Project Health Intelligence', icon: Activity },
        { id: 'documentation', label: 'Documentation Workspace', icon: FileText },
      ],
    },
    {
      title: 'System Design',
      items: [
        { id: 'architecture', label: 'Architecture & Design', icon: Layers },
      ],
    },
  ];

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-[#172638]/50 backdrop-blur-[1px] md:hidden"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-screen w-64 shrink-0 flex-col border-r border-[#24374F] bg-[#172638] text-[#F1F5F9] transition-transform duration-200 md:sticky md:top-0 md:z-auto md:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Brand Identity */}
        <div
          onClick={() => handleTabClick('overview')}
          className="px-4 py-3.5 border-b border-[#24374F] flex items-center gap-3 cursor-pointer hover:bg-[#1D3046] transition-colors"
        >
          <div className="w-9 h-9 rounded-lg bg-[#147D70] border border-[#239C8D]/50 flex items-center justify-center text-white shrink-0 shadow-xs">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[14px] font-bold text-white leading-tight tracking-tight truncate">
              Project Intelligence
            </h2>
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#5FC7B8] block truncate mt-0.5">
              Enterprise Command
            </span>
          </div>
        </div>

        {/* Navigation Sections */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {navSections.map((sec, sIdx) => (
            <div key={sIdx}>
              <p className="px-2.5 text-[11px] font-bold uppercase tracking-[0.11em] text-[#94A3B8] mb-2">
                {sec.title}
              </p>
              <div className="space-y-1">
                {sec.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleTabClick(item.id)}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[13px] transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#21354D] text-white font-bold border-l-[3px] border-[#2DB8A6] pl-[7px]'
                          : 'text-[#E2E8F0] hover:text-white hover:bg-[#1D2F45] font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-[#5FC7B8]' : 'text-[#94A3B8]'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </div>
                      {item.badge && (
                        <span
                          className={`text-[11px] px-1.5 py-0.5 rounded font-semibold ${
                            isActive
                              ? 'bg-[#147D70] text-white'
                              : 'bg-[#23364E] text-[#CBD5E1]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Command Footer */}
        <div className="px-4 py-3 border-t border-[#24374F] bg-[#132030]">
          <div className="flex items-center justify-between text-[11px] font-mono text-[#94A3B8]">
            <span>PLATFORM BUILD</span>
            <span className="text-[#5FC7B8] font-semibold">MILESTONES 1–4</span>
          </div>
        </div>
      </aside>
    </>
  );
}
