export default function VitalsCard({ label, value, unit = '', helperText = '', tone = 'green' }) {
  const toneClasses = {
    green: 'border-green-100 bg-green-50 text-green-700',
    blue: 'border-blue-100 bg-blue-50 text-blue-700',
    rose: 'border-rose-100 bg-rose-50 text-rose-700',
    amber: 'border-amber-100 bg-amber-50 text-amber-700'
  };

  return (
    <div className={`motion-card min-w-0 rounded-xl border p-3 ${toneClasses[tone] || toneClasses.green}`}>
      <p className="text-xs font-semibold uppercase leading-tight tracking-wide">{label}</p>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-1">
        <span className="text-2xl font-bold leading-tight text-brand-primary">{value}</span>
        {unit && <span className="text-xs font-semibold text-gray-700">{unit}</span>}
      </div>
      {helperText && <p className="mt-1 text-xs leading-snug text-gray-700">{helperText}</p>}
    </div>
  );
}
