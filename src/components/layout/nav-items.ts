import { Bookmark, BookOpen, Heart, History, Home, LayoutGrid, User } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export const primaryNav: NavItem[] = [
  { to: '/', label: '首页', icon: Home, end: true },
  { to: '/browse', label: '分类', icon: LayoutGrid },
  { to: '/library', label: '追番', icon: Bookmark },
  { to: '/favorites', label: '收藏', icon: Heart },
  { to: '/shelf', label: '书架', icon: BookOpen },
  { to: '/history', label: '历史', icon: History },
];

/** 移动端底栏：搜索入口在顶栏图标，这里保留追番/收藏/书架/历史与账号。 */
export const mobileNav: NavItem[] = [
  { to: '/', label: '首页', icon: Home, end: true },
  { to: '/browse', label: '分类', icon: LayoutGrid },
  { to: '/library', label: '追番', icon: Bookmark },
  { to: '/favorites', label: '收藏', icon: Heart },
  { to: '/shelf', label: '书架', icon: BookOpen },
  { to: '/history', label: '历史', icon: History },
  { to: '/account', label: '我的', icon: User },
];
