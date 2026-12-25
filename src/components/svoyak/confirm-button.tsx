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
import { KeyButton } from './key-button';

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

/** The variants that are thick keys; the others stay a flat button. */
const KEY_TONES = {
  default: 'main',
  outline: 'plain',
  destructive: 'danger',
} as const;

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
  const tone =
    variant && variant in KEY_TONES
      ? KEY_TONES[variant as keyof typeof KEY_TONES]
      : null;
  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {tone ? (
          <KeyButton tone={tone} {...button}>
            {label}
          </KeyButton>
        ) : (
          <Button variant={variant} {...button}>
            {label}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="text-base">{detail}</DialogDescription>
        <div className="grid grid-cols-2 gap-3">
          {/* Flat: on dark pine a plain key looks like the main one */}
          <Button
            variant="outline"
            onClick={() => setIsOpen(false)}
            className="h-14 rounded-2xl text-base font-bold whitespace-normal"
          >
            {cancel}
          </Button>
          <KeyButton
            tone={variant === 'destructive' ? 'danger' : 'main'}
            onClick={() => {
              setIsOpen(false);
              onConfirm();
            }}
            className="text-base"
          >
            {confirm}
          </KeyButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}
