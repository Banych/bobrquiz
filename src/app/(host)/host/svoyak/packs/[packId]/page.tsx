import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { IdSchema, SvoyakError } from '@application/dtos/svoyak.dto';
import type { PackClips } from '@application/dtos/svoyak-clip.dto';
import type { PackContent } from '@application/dtos/svoyak-pack.dto';
import { getServices } from '@application/services/factories';
import { PackEditor } from '@components/svoyak/pack-editor';
import { getCurrentUserId } from '@infrastructure/auth/get-current-user';
import { requestLanguage } from '@lib/svoyak-request-language';
import { svoyakText } from '@lib/svoyak-text';

export const dynamic = 'force-dynamic';

/** In place of an id: a pack that is not saved yet. */
const NEW = 'new';
const NO_CLIPS: PackClips = { clips: [], usedBytes: 0 };

type PackPageProps = { params: Promise<{ packId: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { gameName, packs } = svoyakText[await requestLanguage()];
  return { title: `${packs.pageTitle} — ${gameName}` };
}

/** Someone else's pack shows the same not-found page as a missing one. */
const requirePack = async (
  packId: string,
  userId: string
): Promise<{ content: PackContent; clips: PackClips }> => {
  if (!IdSchema.safeParse(packId).success) notFound();
  try {
    const { svoyakPackService, svoyakClipService } = getServices();
    const { content } = await svoyakPackService.get(userId, packId);
    return { content, clips: await svoyakClipService.list(userId, packId) };
  } catch (error) {
    if (error instanceof SvoyakError && error.code === 'notFound') notFound();
    throw error;
  }
};

export default async function SvoyakPackPage({ params }: PackPageProps) {
  const { packId } = await params;
  const userId = await getCurrentUserId();
  if (!userId) redirect('/login?redirect=%2Fhost%2Fsvoyak');
  if (!getServices().svoyakService.mayHost(userId)) notFound();

  const isNew = packId === NEW;
  const pack = isNew ? null : await requirePack(packId, userId);
  return (
    <PackEditor
      // Another pack starts with its own questions
      key={packId}
      packId={isNew ? null : packId}
      savedContent={pack?.content ?? null}
      savedClips={pack?.clips ?? NO_CLIPS}
      initialLanguage={await requestLanguage()}
    />
  );
}
