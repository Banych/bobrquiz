'use client';

import { useEffect, useRef, useState } from 'react';
import type { ClipView, PackClips } from '@application/dtos/svoyak-clip.dto';
import { requestCode } from '@lib/svoyak-api';
import { CANCELLED, deleteClip, uploadClip } from '@lib/svoyak-clip-upload';
import { isSamePosition, type CellPosition } from '@lib/svoyak-pack-edit';

export type ClipField = 'clip' | 'answerClip';
/** Where a file goes once it is uploaded. */
export type ClipTarget = { position: CellPosition; field: ClipField };

export const isSameTarget = (
  a: ClipTarget | null,
  b: ClipTarget | null
): boolean =>
  a?.field === b?.field &&
  isSamePosition(a?.position ?? null, b?.position ?? null);

type Upload = {
  name: string;
  percent: number;
  /** Null when its cell is gone. */
  target: ClipTarget | null;
  /** Cancelled, and its place is being given back. */
  isStopping: boolean;
};

/** How the last upload ended, when the host has to know. */
export type UploadNotice = {
  name: string;
  target: ClipTarget | null;
  /** Null: uploaded, and waiting in the list of clips. */
  errorCode: string | null;
};

type Running = { controller: AbortController; target: ClipTarget | null };

/**
 * The files of a pack: one upload at a time, which goes on while other cells
 * are edited, and deleting. `onUploaded` puts a clip where it was meant for;
 * false when that is no longer possible.
 */
export function usePackClips(
  packId: string | null,
  saved: PackClips,
  onUploaded: (clip: ClipView, target: ClipTarget | null) => boolean
) {
  const [clips, setClips] = useState(saved.clips);
  const [usedBytes, setUsedBytes] = useState(saved.usedBytes);
  const [upload, setUpload] = useState<Upload | null>(null);
  const [notice, setNotice] = useState<UploadNotice | null>(null);
  /** Being deleted, so no longer to be chosen. */
  const [removingId, setRemovingId] = useState<string | null>(null);
  const running = useRef<Running | null>(null);
  // The editor as it is when the file has arrived, not when it was chosen
  const uploaded = useRef(onUploaded);
  useEffect(() => {
    uploaded.current = onUploaded;
  });
  useEffect(() => () => running.current?.controller.abort(), []);

  const start = async (file: File, target: ClipTarget): Promise<void> => {
    if (!packId || running.current) return;
    const job: Running = { controller: new AbortController(), target };
    running.current = job;
    const { name } = file;
    setNotice(null);
    setUpload({ name, percent: 0, target, isStopping: false });
    try {
      const clip = await uploadClip(packId, file, {
        signal: job.controller.signal,
        onProgress: (part) =>
          setUpload(
            (now) => now && { ...now, percent: Math.floor(part * 100) }
          ),
      });
      setClips((list) => [...list, clip]);
      setUsedBytes((bytes) => bytes + clip.bytes);
      if (!uploaded.current(clip, job.target)) {
        setNotice({ name, target: null, errorCode: null });
      }
    } catch (error) {
      const errorCode = requestCode(error);
      if (errorCode !== CANCELLED) {
        setNotice({ name, target: job.target, errorCode });
      }
    }
    running.current = null;
    setUpload(null);
  };

  return {
    clips,
    usedBytes,
    upload,
    notice,
    removingId,
    start,
    cancel: () => {
      running.current?.controller.abort();
      setUpload((now) => now && { ...now, isStopping: true });
    },
    dismiss: () => setNotice(null),
    /** Cells have moved or are gone: the file must not land in a wrong one. */
    detach: () => {
      if (running.current) running.current.target = null;
      setUpload((now) => now && { ...now, target: null });
      setNotice((now) => now && { ...now, target: null });
    },
    /** Throws when the server refuses. */
    remove: async ({ id, bytes }: ClipView): Promise<void> => {
      if (!packId) return;
      setRemovingId(id);
      try {
        await deleteClip(packId, id);
        setClips((list) => list.filter((clip) => clip.id !== id));
        setUsedBytes((used) => used - bytes);
      } finally {
        setRemovingId(null);
      }
    },
  };
}

export type PackClipsApi = ReturnType<typeof usePackClips>;
