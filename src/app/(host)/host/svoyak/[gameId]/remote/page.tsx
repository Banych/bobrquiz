import type { Metadata } from 'next';
import { RemoteScreen } from '@components/svoyak/remote-screen';
import { requestLanguage } from '@lib/svoyak-request-language';
import { svoyakText } from '@lib/svoyak-text';
import { requireHostGame } from '../host-game';

export const dynamic = 'force-dynamic';

type RemotePageProps = { params: Promise<{ gameId: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { gameName, remote } = svoyakText[await requestLanguage()];
  return { title: `${remote.title} — ${gameName}` };
}

export default async function SvoyakRemotePage({ params }: RemotePageProps) {
  const { gameId } = await params;
  await requireHostGame(gameId);
  return (
    <RemoteScreen gameId={gameId} initialLanguage={await requestLanguage()} />
  );
}
