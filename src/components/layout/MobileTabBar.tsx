import { BottomTabBar } from './BottomTabBar';
import { mobileNav } from './nav-items';

export function MobileTabBar() {
  return <BottomTabBar items={mobileNav} ariaLabel="移动端导航" />;
}
