import React from 'react';
export const Card = ({ children, className = '' }: { children: React.ReactNode; className?: string }) =>
  <div className={`rounded-2xl bg-[#202124] border border-white/10 p-4 ${className}`}>{children}</div>;
export const Btn = ({ tone = 'plain', className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'plain' | 'blue' | 'red' | 'green' }) =>
  <button type="button" {...p} className={`min-h-10 rounded-full px-4 text-sm font-medium disabled:opacity-40 ${{ plain: 'bg-[#3c4043] text-white', blue: 'bg-[#8ab4f8] text-[#10213f]', red: 'bg-[#ea4335] text-white', green: 'bg-[#81c995] text-[#08260f]' }[tone]} ${className}`} />;
export const inputCls = 'w-full min-h-10 rounded-xl bg-[#131314] border border-white/15 px-3 py-2 text-sm text-white outline-none focus:border-[#8ab4f8]';
export const Badge = ({ children, color = '#9aa0a6' }: { children: React.ReactNode; color?: string }) =>
  <span className="rounded-full border px-2 py-0.5 text-[11px] uppercase" style={{ color, borderColor: color }}>{children}</span>;
export const STATUS_COLOR: Record<string, string> = { done: '#81c995', published: '#81c995', approved: '#8ab4f8', running: '#fdd663', publishing: '#fdd663', queued: '#9aa0a6', draft: '#9aa0a6', failed: '#f28b82', rejected: '#f28b82', publish_unknown: '#f28b82', cancelled: '#9aa0a6', error: '#f28b82', info: '#9aa0a6' };
export const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-6 text-center text-sm text-[#9aa0a6]">{children}</p>;
export const Pre = ({ children }: { children: React.ReactNode }) => <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[#e8eaed]">{children}</div>;
