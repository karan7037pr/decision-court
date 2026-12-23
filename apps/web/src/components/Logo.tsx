export function Logo() {
  return (
    <p className="flex items-center gap-2.5 rounded-lg bg-walnut py-2 pr-4 pl-3 font-serif text-xl sm:text-2xl">
      <svg viewBox="0 0 28 28" className="size-7 fill-brass" aria-hidden="true">
        <g transform="rotate(-38 14 11)">
          <rect x="8" y="5" width="12" height="9" rx="1" />
          <rect x="5.5" y="4" width="3" height="11" rx="1" />
          <rect x="19.5" y="4" width="3" height="11" rx="1" />
          <rect x="12.8" y="14" width="2.6" height="13" rx="1.3" />
        </g>
        <rect x="2" y="24" width="13" height="2.6" rx="1" />
      </svg>
      The courtRoom
    </p>
  );
}
