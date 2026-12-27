import { X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useBack } from '../lib/back';

const CLOSE_MS = 160;

interface Props {
  title: string;
  onClose: () => void;
  onLeave?: () => boolean; // return false to stay open, for example to ask about unsaved text
  children: (close: () => void) => ReactNode;
}

// `children` gets a function that closes the sheet without asking
export function Sheet({ title, onClose, onLeave, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    // Otherwise the Close button gets the focus
    (dialog.querySelector<HTMLElement>('[data-autofocus]') ?? dialog).focus();
  }, []);

  const close = () => {
    if (closing) return;
    setClosing(true);
    setTimeout(onClose, CLOSE_MS);
  };
  const leave = () => {
    if (onLeave?.() !== false) close();
  };
  useBack(leave);

  return createPortal(
    <dialog
      ref={ref}
      className="sheet"
      tabIndex={-1}
      aria-label={title}
      data-closing={closing || undefined}
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      onClick={(event) => {
        if (event.target === ref.current) leave();
      }}
    >
      <header className="flex items-center justify-between py-2 pl-5 pr-2">
        <h2 className="text-xl font-bold">{title}</h2>
        <button type="button" onClick={leave} aria-label="Close" className="grid size-12 place-items-center rounded-full text-soft active:bg-sunk">
          <X size={24} />
        </button>
      </header>
      {children(close)}
    </dialog>,
    document.body
  );
}
