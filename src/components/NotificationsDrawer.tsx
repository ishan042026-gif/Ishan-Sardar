import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Bell, Image as ImageIcon, Film, UserPlus, Shield, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { NotificationItem } from '../lib/types';
import { formatDateTime } from '../lib/format';

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  lastReadMs: number;
  onMarkAllRead: () => void;
}

const ICON_MAP = {
  member_joined: UserPlus,
  photo_uploaded: ImageIcon,
  video_uploaded: Film,
  upload_completed: CheckCircle2,
  upload_failed: AlertCircle,
  access_changed: Shield,
};

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  open,
  onClose,
  notifications,
  lastReadMs,
  onMarkAllRead,
}) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 bg-[#26141C]/40 backdrop-blur-xs flex justify-end"
          onClick={onClose}
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md h-full bg-[var(--surface-card)] border-l border-[var(--border-hairline)] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-semibold">Notifications</h2>
                <p className="text-xs text-[var(--text-muted)]">Recent family vault activity</p>
              </div>
              <div className="flex items-center gap-2">
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-xs font-semibold text-[#B55D77] dark:text-[#F4B9CF] hover:underline px-2 py-2 whitespace-nowrap"
                  >
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close notifications"
                  className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-[var(--surface-cream)] transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]">
              {notifications.length === 0 ? (
                <div className="py-16 px-8 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#FCEBF2] dark:bg-[#3A2530] mx-auto flex items-center justify-center text-[#B55D77] dark:text-[#F4B9CF]">
                    <Bell className="w-6 h-6" />
                  </div>
                  <p className="font-display text-xl font-semibold">All quiet for now</p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    New uploads, family joins, and access updates will appear here.
                  </p>
                </div>
              ) : (
                notifications.map((item) => {
                  const Icon = ICON_MAP[item.type] || Bell;
                  const createdMs = item.createdAt?.toMillis?.() || 0;
                  const isUnread = createdMs > lastReadMs;
                  return (
                    <div
                      key={item.id}
                      className={`px-6 py-4 flex items-start gap-3.5 transition-colors ${
                        isUnread ? 'bg-[#FDF3F7] dark:bg-[#322029]' : ''
                      }`}
                    >
                      <div className="w-9 h-9 rounded-full bg-[#FCEBF2] dark:bg-[#412834] text-[#B55D77] dark:text-[#F4B9CF] flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-semibold text-[var(--text-primary)]">{item.title}</p>
                        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{item.message}</p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {formatDateTime(item.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
