// Module: Adaptive Assistance | Reusable accessible toggle row
export default function SettingToggle({
  id,
  label,
  description,
  checked,
  onChange,
  disabled = false
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-gray-200 bg-white p-4">
      <div className="min-w-0">
        <label htmlFor={id} className="block cursor-pointer text-base font-semibold text-gray-900">
          {label}
        </label>
        {description && <p className="mt-0.5 text-sm text-gray-600">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={Boolean(checked)}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`motion-interactive relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary focus:ring-offset-2 disabled:opacity-50 ${
          checked ? 'bg-brand-primary' : 'bg-gray-300'
        }`}
      >
        <span className="sr-only">{label}</span>
        <span
          className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-7' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}
