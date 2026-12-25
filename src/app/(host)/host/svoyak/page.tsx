import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getServices } from '@application/services/factories';
import { GamesScreen } from '@components/svoyak/games-screen';
import { getCurrentUserId } from '@infrastructure/auth/get-current-user';
import { requestLanguage } from '@lib/svoyak-request-language';
import { svoyakText } from '@lib/svoyak-text';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: svoyakText[await requestLanguage()].games.title };
}

export default async function SvoyakGamesPage() {
  // The proxy already sends signed-out visitors to login; this covers a session
  // that ends between the proxy and the page
  const userId = await getCurrentUserId();
  if (!userId) redirect('/login?redirect=%2Fhost%2Fsvoyak');
  const { svoyakService, svoyakPackService } = getServices();
  if (!svoyakService.mayHost(userId)) notFound();

  const [games, packs] = await Promise.all([
    svoyakService.listGames(userId),
    svoyakPackService.list(userId),
  ]);
  return (
    <GamesScreen
      games={games.map(({ id, joinCode, content, state }) => ({
        id,
        title: content.title,
        joinCode,
        phase: state.phase,
      }))}
      packs={packs}
      initialLanguage={await requestLanguage()}
    />
  );
}
