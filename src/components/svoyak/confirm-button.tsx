'use client';

import { useState, type ComponentProps, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

type ConfirmButtonProps = Omit<
  ComponentProps<typeof Button>,
  'onClick' | 'children' | 'title'
> & {
  /** An icon needs an `aria-label`, a `title` and a `confirm` too. */
  label: ReactNode;
  /** The question; the button's own label when it says enough. */
  title?: ReactNode;
  detail: string;
  /** On the button that does it. */
  confirm?: ReactNode;
  cancel: string;
  onConfirm: () => void;
};

/** Asks once more before something that is hard to take back. */
export function ConfirmButton({
  label,
  title = label,
  detail,
  confirm = label,
  cancel,
  onConfirm,
  variant = 'outline',
  ...button
}: ConfirmButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} {...button}>
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="text-base">{detail}</DialogDescription>
        <div className="grid grid-cols-2 gap-3">
          <Button
            variant="outline"
            onClick={() => setIsOpen(false)}
            className="h-14 text-base whitespace-normal"
          >
            {cancel}
          </Button>
          <Button
            variant={variant === 'destructive' ? 'destructive' : 'default'}
            onClick={() => {
              setIsOpen(false);
              onConfirm();
            }}
            className="h-14 text-base whitespace-normal"
          >
            {confirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
