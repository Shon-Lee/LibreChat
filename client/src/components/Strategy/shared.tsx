import {
  BookOpen,
  Check,
  Compass,
  Flag,
  Globe,
  Home,
  MessageSquare,
  Scale,
  Shield,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export const STRATEGY_BASE = '/strategy';
export const icons: Record<string, LucideIcon> = {
  home: Home,
  compass: Compass,
  flag: Flag,
  globe: Globe,
  scale: Scale,
  shield: Shield,
  chat: MessageSquare,
  money: Wallet,
  check: Check,
  book: BookOpen,
};
