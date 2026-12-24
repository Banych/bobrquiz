import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { IdSchema, SvoyakError } from '@application/dtos/svoyak.dto';
import type { PackContent } from '@application/dtos/svoyak-pack.dto';
import { getServices } from '@application/services/factories';
import { PackImport } from '@components/svoyak/pack-import';
import { getCurrentUserId } from '@infrastructure/auth/get-current-user';
import { requestLanguage } from '@lib/svoyak-request-language';
import { svoyakText } from '@lib/svoyak-text';

export const dynamic = 'force-dynamic';

/** In place of an id: a pack that is not saved yet. */
const NEW = 'new';

type PackPageProps = { params: Promise<{ packId: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { gameName, packs } = svoyakText[await requestLanguage()];
  return { title: `${packs.pageTitle} — ${gameName}` };
}

/** Someone else's pack shows the same not-found page as a missing one. */
const requirePack = async (
  packId: string,
  userId: string
): Promise<PackContent> => {
  if (!IdSchema.safeParse(packId).success) notFound();
  try {
    const { svoyakPackService } = getServices();
    return (await svoyakPackService.get(userId, packId)).content;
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
  const content = isNew ? null : await requirePack(packId, userId);
  return (
    <PackImport
      // Another pack starts with its own text
      key={packId}
      packId={isNew ? null : packId}
      savedJson={content ? JSON.stringify(content, null, 2) : ''}
      initialLanguage={await requestLanguage()}
    />
  );
}
