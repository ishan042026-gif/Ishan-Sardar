import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#26141C]/45 backdrop-blur-xs"
          onClick={onCancel}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="surface-card rounded-3xl p-6 max-w-sm w-full space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <h3 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{title}</h3>
              <button
                type="button"
                onClick={onCancel}
                aria-label="Close dialog"
                className="min-w-[40px] min-h-[40px] -mt-1 -mr-2 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[#FCEBF2] dark:hover:bg-[#3A2730] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{description}</p>
            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={onCancel}
                className="px-5 py-2.5 rounded-full text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-cream)] transition-colors min-h-[44px]"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onConfirm}
                className={`px-5 py-2.5 rounded-full text-sm font-semibold min-h-[44px] transition-opacity disabled:opacity-60 ${
                  destructive
                    ? 'bg-[#B94662] text-white hover:opacity-95'
                    : 'btn-pastel'
                }`}
              >
                {busy ? 'Please wait...' : confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
