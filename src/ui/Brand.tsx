import { Heart, LogOut, Search } from 'lucide-react';

interface Props {
  onSearch?: () => void;
  onLogOut?: () => void;
}

// The app's name, at the top of every screen
export function Brand({ onSearch, onLogOut }: Props) {
  return (
    <header className="brand-bar sticky top-0 z-10 -mx-4 mb-4 border-b border-line bg-card px-4 pt-[var(--top)]">
      <div className="flex min-h-16 items-center gap-3 py-2">
        <span className="brand-mark grid size-10 shrink-0 place-items-center rounded-2xl bg-brand text-on-brand">
          <Heart size={22} fill="currentColor" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-bold leading-tight tracking-tight">Assignify</span>
          <span className="block text-[0.625rem] font-bold uppercase leading-tight tracking-[0.2em] text-soft">Assignment Planner</span>
        </span>
        {onSearch && (
          <button onClick={onSearch} aria-label="Search" className="grid size-12 shrink-0 place-items-center rounded-full text-soft active:bg-sunk">
            <Search size={24} />
          </button>
        )}
        {onLogOut && (
          <button onClick={onLogOut} aria-label="Log out" className="-mr-2 grid size-12 shrink-0 place-items-center rounded-full text-soft active:bg-sunk">
            <LogOut size={22} />
          </button>
        )}
      </div>
    </header>
  );
}
