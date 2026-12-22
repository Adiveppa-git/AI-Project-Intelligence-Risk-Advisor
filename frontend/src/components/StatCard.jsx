import React from 'react';

export default function StatCard({
  title,
  value,
  subtext,
  icon: Icon,
  trend,
  color = 'teal',
  onClick,
}) {
  const colorStyles = {
    teal: {
      rail: 'border-l-[3px] border-l-[#147D70]',
      bg: 'bg-[#E7F4F2]',
      text: 'text-[#147D70]',
      border: 'hover:border-[#147D70]',
    },
    indigo: {
      rail: 'border-l-[3px] border-l-[#172638]',
      bg: 'bg-[#ECEFF2]',
      text: 'text-[#172638]',
      border: 'hover:border-[#334155]',
    },
    emerald: {
      rail: 'border-l-[3px] border-l-[#2F7D5B]',
      bg: 'bg-[#ECF5F0]',
      text: 'text-[#2F7D5B]',
      border: 'hover:border-[#2F7D5B]',
    },
    amber: {
      rail: 'border-l-[3px] border-l-[#E3A13A]',
      bg: 'bg-[#FDF6EA]',
      text: 'text-[#B57B18]',
      border: 'hover:border-[#E3A13A]',
    },
    rose: {
      rail: 'border-l-[3px] border-l-[#D65B55]',
      bg: 'bg-[#FDF1F0]',
      text: 'text-[#C24741]',
      border: 'hover:border-[#D65B55]',
    },
    blue: {
      rail: 'border-l-[3px] border-l-[#2F6A87]',
      bg: 'bg-[#EBF4F6]',
      text: 'text-[#255870]',
      border: 'hover:border-[#2F6A87]',
    },
  };

  const c = colorStyles[color] || colorStyles.teal;

  return (
    <div
      onClick={onClick}
      className={`group relative bg-white border border-[#DCE1DA] ${c.rail} rounded-lg p-4 shadow-xs transition-all duration-150 hover:shadow-sm ${
        onClick ? 'cursor-pointer ' + c.border : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.06em] text-[#334155]">
            {title}
          </p>
          <h3 className="text-2xl font-extrabold text-[#172638] mt-1 tracking-tight tabular-nums">
            {value}
          </h3>
          {subtext && (
            <p className="text-[13px] font-medium text-[#334155] mt-1 leading-snug">{subtext}</p>
          )}
        </div>
        {Icon && (
          <div
            className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${c.bg} ${c.text}`}
          >
            <Icon className="w-4 h-4" />
          </div>
        )}
      </div>
      {trend && (
        <div className="mt-3 pt-2.5 border-t border-[#ECEFE9] text-xs font-semibold text-[#334155] flex items-center justify-between">
          {trend}
        </div>
      )}
    </div>
  );
}
