
function MetricCard({
  title,
  value,
  description,
  icon: Icon,
  color,
}: {
  title: string;
  value: string | number;
  description: string;
  icon: React.ElementType;
  color: string;
}) {
  return (
    <div className="
      rounded-2xl
      border border-slate-200
      bg-white
      p-5
      shadow-sm
      transition-all duration-300
      hover:-translate-y-1
      hover:shadow-lg
      hover:border-blue-400

      dark:border-[#1a2c4e]
      dark:bg-[#0f1c34]
      dark:hover:border-blue-500/40
      dark:shadow-lg
    ">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            {title}
          </p>

          <h3 className="mt-2 text-3xl font-extrabold text-slate-900 dark:text-white">
            {value}
          </h3>

          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {description}
          </p>
        </div>

        <div
          className="flex h-12 w-12 items-center justify-center rounded-xl"
          style={{
            backgroundColor: `${color}22`,
            color: color,
          }}
        >
          <Icon size={23} />
        </div>
      </div>
    </div>
  );
}
