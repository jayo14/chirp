'use client';

import * as React from 'react';
import {
  Ban, Banknote, Bell, Bot, Check, ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight, CircleAlert, CircleCheck, CircleDot, CircleX,
  Clock, Cloud, Copy, CreditCard, Database, Download, Ellipsis, EllipsisVertical, ExternalLink, Eye, EyeOff, FileText, FlaskConical,
  GraduationCap, Handshake, HardDrive, History, House, Inbox, Info, KeyRound, Landmark, LayoutDashboard, Link2, Lock, LogOut,
  Mail, Menu, MessageCircle, Moon, PanelLeftClose, PanelLeftOpen, Pencil, Phone, Plus, Printer, QrCode, RefreshCw, Search, Send, Settings,
  ShieldCheck, Smartphone, Sparkles, Sun, Trash2, TriangleAlert, Undo2, Upload, UserPlus, Users, Wallet, Wifi, X, Zap, ArrowDown, ArrowUp,
  TrendingUp, ChartColumn, Newspaper, Wrench, MessagesSquare, Hourglass, SunMedium, Play, Workflow, type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/** Material-style names used across the dashboard, mapped to Lucide. Unknown names fall back to a dot. */
const ICONS: Record<string, LucideIcon> = {
  access_time: Clock, schedule: Clock, account_balance: Landmark, add: Plus, arrow_downward: ArrowDown, arrow_upward: ArrowUp,
  attach_money: Banknote, auto_awesome: Sparkles, autorenew: RefreshCw, refresh: RefreshCw, sync: RefreshCw, block: Ban, bolt: Zap,
  cancel: CircleX, chat: MessageCircle, check: Check, check_circle: CircleCheck, chevron_right: ChevronRight, close: X, cloud: Cloud,
  credit_card: CreditCard, dashboard: LayoutDashboard, database: Database, delete: Trash2, description: FileText, download: Download,
  edit: Pencil, email: Mail, error: CircleAlert, expand_more: ChevronDown, group: Users, people: Users, handshake: Handshake, home: House,
  hourglass_bottom: Hourglass, inbox: Inbox, link: Link2, logout: LogOut, menu: Menu, more_vert: EllipsisVertical, more_horiz: Ellipsis,
  notifications: Bell, payments: Wallet, person_add: UserPlus, phone: Phone, publish: Upload, qr_code_2: QrCode, robot: Bot, smart_toy: Bot,
  school: GraduationCap, search: Search, send: Send, settings: Settings, smartphone: Smartphone, storage: HardDrive, undo: Undo2,
  verified: ShieldCheck, visibility: Eye, visibility_off: EyeOff, wifi: Wifi, keyboard_double_arrow_left: ChevronsLeft,
  keyboard_double_arrow_right: ChevronsRight, left_panel_close: PanelLeftClose, left_panel_open: PanelLeftOpen, light_mode: Sun,
  dark_mode: Moon, science: FlaskConical, warning: TriangleAlert, info: Info, open_in_new: ExternalLink, content_copy: Copy,
  forum: MessagesSquare, hourglass_empty: Hourglass, users: Users, newspaper: Newspaper, build: Wrench, wb_sunny: SunMedium, play_arrow: Play, workflow: Workflow, history: History, print: Printer, key: KeyRound, lock: Lock, trending_up: TrendingUp, bar_chart: ChartColumn,
};

interface IconProps extends Omit<React.SVGAttributes<SVGSVGElement>, 'fill'> {
  name: string;
  size?: number | string;
  // accepted for backwards compatibility with the old font icon; Lucide ignores them
  weight?: number;
  fill?: number | string;
  grade?: number;
  opticalSize?: number;
}

export function Icon({ name, className, size, weight: _w, fill: _f, grade: _g, opticalSize: _o, ...props }: IconProps) {
  const Cmp = ICONS[name] ?? CircleDot;
  return <Cmp aria-hidden="true" className={cn('size-5 shrink-0', className)} width={size} height={size} {...props} />;
}
