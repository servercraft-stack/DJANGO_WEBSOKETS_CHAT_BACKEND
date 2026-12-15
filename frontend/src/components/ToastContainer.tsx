import { useToastStore } from '../store/toastStore';
import type { Toast, ToastType } from '../store/toastStore';

const toastConfig: Record<ToastType, { bg: string; border: string; icon: string; iconColor: string }> = {
  info: {
    bg: 'bg-primary-container',
    border: 'border-primary',
    icon: 'info',
    iconColor: 'text-on-primary-container',
  },
  success: {
    bg: 'bg-secondary-container',
    border: 'border-green-500',
    icon: 'check_circle',
    iconColor: 'text-green-600 dark:text-green-400',
  },
  error: {
    bg: 'bg-error-container',
    border: 'border-error',
    icon: 'error',
    iconColor: 'text-on-error-container',
  },
  warning: {
    bg: 'bg-tertiary-container',
    border: 'border-amber-500',
    icon: 'warning',
    iconColor: 'text-amber-600 dark:text-amber-400',
  },
  friend_request: {
    bg: 'bg-primary-container',
    border: 'border-primary',
    icon: 'person_add',
    iconColor: 'text-on-primary-container',
  },
};

function ToastItem({ toast }: { toast: Toast }) {
  const removeToast = useToastStore((s) => s.removeToast);
  const config = toastConfig[toast.type];

  return (
    <div
      className={`
        ${config.bg} border-l-4 ${config.border}
        rounded-xl shadow-lg p-4 min-w-[320px] max-w-[420px]
        flex items-start gap-3
        animate-in slide-in-from-right-full
        transition-all duration-300
        cursor-pointer hover:shadow-xl
      `}
      onClick={() => {
        if (toast.onClick) toast.onClick();
        removeToast(toast.id);
      }}
      role="alert"
    >
      {/* Icon */}
      <span className={`material-symbols-outlined text-[22px] mt-0.5 flex-shrink-0 ${config.iconColor}`}>
        {config.icon}
      </span>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <p className={`font-label-lg ${toast.type === 'friend_request' ? 'text-on-primary-container' : 'text-on-surface'}`} style={{ fontSize: '14px', fontWeight: 600 }}>
          {toast.title}
        </p>
        {toast.message && (
          <p className="font-body-md text-on-surface-variant mt-0.5" style={{ fontSize: '13px' }}>
            {toast.message}
          </p>
        )}
        {toast.actionLabel && toast.actionOnClick && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              toast.actionOnClick!();
              removeToast(toast.id);
            }}
            className="mt-2 font-label-lg text-primary underline hover:no-underline"
            style={{ fontSize: '13px', fontWeight: 600 }}
          >
            {toast.actionLabel}
          </button>
        )}
      </div>

      {/* Close button */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          removeToast(toast.id);
        }}
        className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center hover:bg-black/10 transition-colors"
      >
        <span className="material-symbols-outlined text-on-surface-variant text-[16px]">close</span>
      </button>
    </div>
  );
}

export default function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 z-[100] flex flex-col gap-3 pointer-events-none">
      {toasts.map((toast) => (
        <div key={toast.id} className="pointer-events-auto">
          <ToastItem toast={toast} />
        </div>
      ))}
    </div>
  );
}
