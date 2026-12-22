import React from 'react';

export default function Badge({ children, variant = 'default', size = 'md', ...props }) {
  const sizeClasses = {
    xs: 'text-[10px] px-2 py-0.5',
    sm: 'text-xs px-2 py-0.5',
    md: 'text-xs px-2.5 py-1',
    lg: 'text-sm px-3 py-1.5',
  };

  const variantMap = {
    // High-contrast White Enterprise semantic badges
    Critical: 'bg-[#FDF1F0] text-[#A83832] border-[#E8AEAA] font-semibold',
    critical: 'bg-[#FDF1F0] text-[#A83832] border-[#E8AEAA] font-semibold',
    High: 'bg-[#FCEFE9] text-[#A14B22] border-[#E7BAA5] font-semibold',
    high: 'bg-[#FCEFE9] text-[#A14B22] border-[#E7BAA5] font-semibold',
    Medium: 'bg-[#FDF6EA] text-[#8F5D0D] border-[#E6C78A] font-semibold',
    medium: 'bg-[#FDF6EA] text-[#8F5D0D] border-[#E6C78A] font-semibold',
    Low: 'bg-[#EFF6FB] text-[#1D4ED8] border-[#BFDBFE] font-semibold',
    low: 'bg-[#EFF6FB] text-[#1D4ED8] border-[#BFDBFE] font-semibold',
    Healthy: 'bg-[#ECF5F0] text-[#1E5C40] border-[#A7D7BE] font-semibold',
    healthy: 'bg-[#ECF5F0] text-[#1E5C40] border-[#A7D7BE] font-semibold',
    'Needs Attention': 'bg-[#FDF6EA] text-[#8F5D0D] border-[#E6C78A] font-semibold',
    'needs attention': 'bg-[#FDF6EA] text-[#8F5D0D] border-[#E6C78A] font-semibold',
    'At Risk': 'bg-[#FCEFE9] text-[#A14B22] border-[#E7BAA5] font-semibold',
    'at risk': 'bg-[#FCEFE9] text-[#A14B22] border-[#E7BAA5] font-semibold',

    // Execution Status
    completed: 'bg-[#ECF5F0] text-[#1E5C40] border-[#A7D7BE] font-medium',
    Completed: 'bg-[#ECF5F0] text-[#1E5C40] border-[#A7D7BE] font-medium',
    in_progress: 'bg-[#E7F4F2] text-[#0F5D53] border-[#9FD5CD] font-medium',
    'In progress': 'bg-[#E7F4F2] text-[#0F5D53] border-[#9FD5CD] font-medium',
    pending: 'bg-[#FDF6EA] text-[#8F5D0D] border-[#E6C78A] font-medium',
    Pending: 'bg-[#FDF6EA] text-[#8F5D0D] border-[#E6C78A] font-medium',
    active: 'bg-[#FDF1F0] text-[#A83832] border-[#E8AEAA] font-medium',
    unresolved: 'bg-[#FDF1F0] text-[#A83832] border-[#E8AEAA] font-medium',
    delayed: 'bg-[#FCEFE9] text-[#A14B22] border-[#E7BAA5] font-medium',
    Delayed: 'bg-[#FCEFE9] text-[#A14B22] border-[#E7BAA5] font-medium',
    overdue: 'bg-[#FDF1F0] text-[#A83832] border-[#E8AEAA] font-semibold',
    Overdue: 'bg-[#FDF1F0] text-[#A83832] border-[#E8AEAA] font-semibold',

    // File Formats
    pdf: 'bg-[#FDF1F0] text-[#A83832] border-[#E8AEAA] font-mono',
    PDF: 'bg-[#FDF1F0] text-[#A83832] border-[#E8AEAA] font-mono',
    docx: 'bg-[#EFF3F6] text-[#1E4468] border-[#B9CCDF] font-mono',
    DOCX: 'bg-[#EFF3F6] text-[#1E4468] border-[#B9CCDF] font-mono',
    csv: 'bg-[#ECF5F0] text-[#1E5C40] border-[#A7D7BE] font-mono',
    CSV: 'bg-[#ECF5F0] text-[#1E5C40] border-[#A7D7BE] font-mono',
    txt: 'bg-[#EFF2EF] text-[#334155] border-[#CBD5E1] font-mono',
    TXT: 'bg-[#EFF2EF] text-[#334155] border-[#CBD5E1] font-mono',

    // Generic Enterprise Accents (Teal #147D70 Primary)
    primary: 'bg-[#E7F4F2] text-[#0F5D53] border-[#9FD5CD]',
    secondary: 'bg-[#EFF2EF] text-[#334155] border-[#CBD5E1]',
    success: 'bg-[#ECF5F0] text-[#1E5C40] border-[#A7D7BE]',
    warning: 'bg-[#FDF6EA] text-[#8F5D0D] border-[#E6C78A]',
    danger: 'bg-[#FDF1F0] text-[#A83832] border-[#E8AEAA]',
    info: 'bg-[#EBF4F6] text-[#195364] border-[#B1D3DC]',
    default: 'bg-[#EFF2EF] text-[#334155] border-[#CBD5E1]',
  };

  const styleClass = variantMap[variant] || variantMap.default;

  return (
    <span
      {...props}
      className={`inline-flex items-center gap-1.5 rounded-md border ${sizeClasses[size] || sizeClasses.md} ${styleClass} whitespace-nowrap`}
    >
      {children}
    </span>
  );
}
