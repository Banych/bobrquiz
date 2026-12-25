'use client';

import { useState } from 'react';
import type { PublicSeat, SeatChange } from '@application/dtos/svoyak.dto';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { PLAYER_NAME_MAX_LENGTH } from '@application/dtos/player-input-limits';
import { cleanLine } from '@lib/svoyak-api';
import { flipSign, readScore } from '@lib/svoyak-board';
import type { SvoyakText } from '@lib/svoyak-text';
import { ConfirmButton } from './confirm-button';
import { FIELD, KeyButton, SeatDot } from './key-button';

type SeatEditorProps = {
  seat: PublicSeat;
  text: SvoyakText;
  /** A tap is being sent. */
  busy: boolean;
  /** Waits for a new phone. */
  isMoving: boolean;
  /** In the lobby everybody has 0. */
  hasScore: boolean;
  /** Each resolves to whether the server did it. */
  onScore: (score: number) => Promise<boolean>;
  onChange: (change: SeatChange) => Promise<boolean>;
  onRemove: () => Promise<boolean>;
};

/** One player's score, name and phone, behind a button in the list. */
export function SeatEditor({ seat, text, ...actions }: SeatEditorProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          aria-label={text.remote.editPlayer(seat.name)}
          className="h-11 shrink-0 rounded-xl bg-transparent font-bold"
        >
          {text.remote.edit}
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        // The keyboard would cover the rest
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="max-h-[90dvh] overflow-y-auto"
      >
        <DialogTitle className="text-xl leading-tight font-black break-words">
          <SeatDot seat={seat} /> {seat.name}
        </DialogTitle>
        <SeatForm
          seat={seat}
          text={text}
          {...actions}
          close={() => setIsOpen(false)}
        />
        <KeyButton
          tone="plain"
          onClick={() => setIsOpen(false)}
          className="h-12 text-base"
        >
          {text.remote.close}
        </KeyButton>
      </DialogContent>
    </Dialog>
  );
}

/** Opened anew each time, so it starts with the score and name of now. */
function SeatForm({
  seat,
  text: { remote, cancel },
  busy,
  isMoving,
  hasScore,
  onScore,
  onChange,
  onRemove,
  close,
}: SeatEditorProps & { close: () => void }) {
  const [score, setScore] = useState(String(seat.score));
  const [name, setName] = useState(seat.name);
  const newScore = readScore(score);
  const newName = cleanLine(name);

  // Closed either way: the remote behind it shows the result or the error
  const send = (sent: Promise<boolean>) => {
    close();
    void sent;
  };

  return (
    <div className="space-y-5">
      {hasScore ? (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (newScore !== null) send(onScore(newScore));
          }}
        >
          <Label htmlFor={`score-${seat.id}`}>{remote.score}</Label>
          <div className="flex gap-2">
            <KeyButton
              type="button"
              tone="plain"
              aria-label={remote.plusMinus}
              // The number keyboard of an iPhone has no minus
              onClick={() => setScore(flipSign)}
              className="h-12 w-12 text-lg"
            >
              ±
            </KeyButton>
            <Input
              id={`score-${seat.id}`}
              inputMode="numeric"
              autoComplete="off"
              value={score}
              onChange={(event) => setScore(event.target.value)}
              className={cn(FIELD, 'h-12 text-lg tabular-nums md:text-lg')}
            />
          </div>
          <KeyButton
            type="submit"
            disabled={busy || newScore === null}
            className="h-12 w-full text-base"
          >
            {remote.setScore}
          </KeyButton>
        </form>
      ) : null}
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (newName) send(onChange({ name: newName }));
        }}
      >
        <Label htmlFor={`name-${seat.id}`}>{remote.name}</Label>
        <Input
          id={`name-${seat.id}`}
          autoComplete="off"
          maxLength={PLAYER_NAME_MAX_LENGTH}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={cn(FIELD, 'h-12 text-lg md:text-lg')}
        />
        <KeyButton
          type="submit"
          tone="plain"
          disabled={busy || !newName || newName === seat.name}
          className="h-12 w-full text-base"
        >
          {remote.rename}
        </KeyButton>
      </form>
      <div className="space-y-2">
        <DialogDescription>{remote.moveDetail(seat.name)}</DialogDescription>
        <KeyButton
          tone="plain"
          disabled={busy}
          onClick={() => send(onChange({ moveOpen: !isMoving }))}
          className="w-full text-base"
        >
          {isMoving ? remote.cancelMove : remote.move}
        </KeyButton>
      </div>
      <ConfirmButton
        variant="destructive"
        label={remote.remove}
        detail={remote.removeDetail}
        cancel={cancel}
        disabled={busy}
        onConfirm={() => send(onRemove())}
        className="h-12 w-full text-base"
      />
    </div>
  );
}
