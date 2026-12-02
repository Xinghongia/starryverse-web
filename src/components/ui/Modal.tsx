import clsx from 'clsx';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './Modal.module.css';

const modalStack: string[] = [];

export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  size = 'md',
  closeOnBackdrop = true,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  size?: 'sm' | 'md' | 'lg';
  closeOnBackdrop?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const [container, setContainer] = useState<Element>(
    () => document.fullscreenElement ?? document.body,
  );

  useEffect(() => {
    const onChange = () => {
      setContainer(document.fullscreenElement ?? document.body);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (!open) return;
    modalStack.push(id);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
      const index = modalStack.lastIndexOf(id);
      if (index >= 0) modalStack.splice(index, 1);
    };
  }, [open, id]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (modalStack[modalStack.length - 1] !== id) return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, id, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className={styles.backdrop}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={closeOnBackdrop ? onClose : undefined}
        >
          <motion.div
            className={clsx(styles.panel, styles[size])}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 0.8, 0.24, 1] }}
            onClick={(event) => event.stopPropagation()}
          >
            <header className={styles.header}>
              <div>
                {eyebrow && <span className={styles.eyebrow}>{eyebrow}</span>}
                <h2 className={styles.title}>{title}</h2>
              </div>
              <button
                type="button"
                className={styles.close}
                onClick={onClose}
                aria-label={`关闭${title}`}
              >
                <X size={18} />
              </button>
            </header>
            <div className={styles.body}>{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    container,
  );
}
